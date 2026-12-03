import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import CompanionToolbar from "./CompanionToolbar";
import { CompanionTransport } from "../../services/companionSocket";
import type { CompanionTool } from "../../types/companion";
import type { LayoutId, Stroke, StrokePoint } from "../../types";

function generateUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    try {
      return crypto.randomUUID();
    } catch (_) {}
  }
  return "stroke-" + Date.now().toString(36) + "-" + Math.random().toString(36).substring(2, 9);
}

export default function CompanionDeck() {
  // Session extraction
  const sessionId = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.split("?")[1] || "");
    return params.get("session") || hashParams.get("session") || "";
  }, []);

  // Connection & sync state
  const [connected, setConnected] = useState(false);
  const connectedRef = useRef(false);
  connectedRef.current = connected;

  const [latency, setLatency] = useState(0);
  const [slideIndex, setSlideIndex] = useState(1);
  const [totalSlides, setTotalSlides] = useState(1);
  const [slideTitle, setSlideTitle] = useState("");
  const [activeLayout, setActiveLayout] = useState<LayoutId>(1);
  const [scriptText, setScriptText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [slideImageUrl, setSlideImageUrl] = useState<string | null>(null);

  // Drawing tools
  const [tool, setTool] = useState<CompanionTool>("pen");
  const [color, setColor] = useState("#facc15"); // default vibrant yellow
  const [strokeWidth, setStrokeWidth] = useState(8); // calibrated for 1080p canvas
  const [canvasMode, setCanvasMode] = useState<"slide" | "blackboard" | "whiteboard" | "grid">("slide");
  const [notesOpen, setNotesOpen] = useState(false);
  const [isSyncingScreen, setIsSyncingScreen] = useState(false);
  const [fitMode, setFitMode] = useState<"contain" | "cover">("contain");

  // Inking canvas & transport
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const transportRef = useRef<CompanionTransport | null>(null);
  const localStrokesRef = useRef<Stroke[]>([]);
  const currentLocalStrokeRef = useRef<Stroke | null>(null);
  const laserPosRef = useRef<StrokePoint | null>(null);
  const isDrawingRef = useRef(false);

  // Setup transport
  useEffect(() => {
    // No pairing secret means the page was not opened from the desktop's QR code / link.
    if (!sessionId) return;
    const transport = new CompanionTransport(sessionId);
    transportRef.current = transport;

    const deviceName = /iPad|Macintosh/i.test(navigator.userAgent) && "ontouchend" in document
      ? "Apple iPad"
      : /iPhone/i.test(navigator.userAgent)
      ? "iPhone"
      : /Android/i.test(navigator.userAgent)
      ? "Android Tablet"
      : "Tablet Browser";

    const sendConnect = () => {
      transport.sendToDesktop({ type: "CONNECT_REQUEST", deviceName });
    };

    transport.setOnConnected(sendConnect);
    sendConnect();

    // Retry sending connect request every second until ACK'd
    const retryInterval = setInterval(() => {
      if (!connectedRef.current) {
        sendConnect();
      }
    }, 1200);

    transport.setOnOutbound((msg) => {
      switch (msg.type) {
        case "CONNECT_ACK":
          setConnected(true);
          connectedRef.current = true;
          break;

        case "STATE_SYNC":
          setConnected(true);
          connectedRef.current = true;
          setSlideIndex(msg.slideIndex);
          setTotalSlides(Math.max(msg.slideIndex, msg.totalSlides));
          setActiveLayout(msg.activeLayout);
          if (msg.slideTitle) setSlideTitle(msg.slideTitle);
          if (msg.scriptText) setScriptText(msg.scriptText);
          if (msg.currentSlideUrl) setSlideImageUrl(msg.currentSlideUrl);
          setIsRecording(msg.isRecording);
          setElapsedMs(msg.elapsedMs);
          localStrokesRef.current = msg.strokes || [];
          redrawCanvas();
          break;

        case "SLIDE_UPDATE":
          setSlideIndex(msg.slideIndex);
          setTotalSlides(Math.max(msg.slideIndex, msg.totalSlides));
          if (msg.slideTitle) setSlideTitle(msg.slideTitle);
          if (msg.currentSlideUrl) {
            setSlideImageUrl(msg.currentSlideUrl);
            setIsSyncingScreen(false);
          }
          break;

        case "LAYOUT_UPDATE":
          setActiveLayout(msg.activeLayout);
          break;

        case "RECORDING_UPDATE":
          setIsRecording(msg.isRecording);
          setElapsedMs(msg.elapsedMs);
          break;

        case "PROMPTER_UPDATE":
          setScriptText(msg.scriptText);
          break;

        case "STROKES_UPDATE":
          localStrokesRef.current = msg.strokes;
          redrawCanvas();
          break;

        case "HEARTBEAT_PONG": {
          const now = Date.now();
          setLatency(Math.max(1, Math.round((now - msg.clientTime) / 2)));
          break;
        }
      }
    });

    // Heartbeat ping
    const pingTimer = setInterval(() => {
      transport.sendToDesktop({
        type: "HEARTBEAT_PING",
        clientTime: Date.now(),
      });
    }, 3500);

    return () => {
      clearInterval(retryInterval);
      clearInterval(pingTimer);
      transport.destroy();
      transportRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // Prevent iOS Safari swipe gestures and scrolling on the drawing canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const preventTouch = (e: TouchEvent) => {
      if (e.cancelable) {
        e.preventDefault();
      }
    };

    canvas.addEventListener("touchstart", preventTouch, { passive: false });
    canvas.addEventListener("touchmove", preventTouch, { passive: false });
    canvas.addEventListener("touchend", preventTouch, { passive: false });
    canvas.addEventListener("touchcancel", preventTouch, { passive: false });

    return () => {
      canvas.removeEventListener("touchstart", preventTouch);
      canvas.removeEventListener("touchmove", preventTouch);
      canvas.removeEventListener("touchend", preventTouch);
      canvas.removeEventListener("touchcancel", preventTouch);
    };
  }, []);

  // Coordinate normalizer for 16:9 stage
  const getNormalizedCoords = useCallback((clientX: number, clientY: number, rawPressure?: number): StrokePoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0, pressure: 0.5 };
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / w));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / h));
    const pressure = rawPressure !== undefined && rawPressure > 0 ? rawPressure : 0.5;
    return { x, y, pressure };
  }, []);

  // Redraw canvas locally with single-point dot support and smooth Bézier curve interpolation
  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const allStrokes = [...localStrokesRef.current];
    if (currentLocalStrokeRef.current) {
      allStrokes.push(currentLocalStrokeRef.current);
    }

    for (const stroke of allStrokes) {
      if (!stroke.points || stroke.points.length === 0) continue;

      ctx.save();
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      const first = stroke.points[0];

      // Single point: render crisp circle dot (dots on 'i', math periods, taps)
      if (stroke.points.length === 1) {
        ctx.beginPath();
        ctx.arc(first.x * canvas.width, first.y * canvas.height, stroke.width * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }

      if (stroke.points.length === 2) {
        ctx.beginPath();
        ctx.moveTo(first.x * canvas.width, first.y * canvas.height);
        ctx.lineTo(stroke.points[1].x * canvas.width, stroke.points[1].y * canvas.height);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      // Smooth handwriting with Midpoint Quadratic Bézier Splines
      ctx.beginPath();
      ctx.moveTo(first.x * canvas.width, first.y * canvas.height);

      for (let i = 1; i < stroke.points.length - 1; i++) {
        const midX = ((stroke.points[i].x + stroke.points[i + 1].x) * 0.5) * canvas.width;
        const midY = ((stroke.points[i].y + stroke.points[i + 1].y) * 0.5) * canvas.height;
        ctx.quadraticCurveTo(stroke.points[i].x * canvas.width, stroke.points[i].y * canvas.height, midX, midY);
      }

      const last = stroke.points[stroke.points.length - 1];
      const prev = stroke.points[stroke.points.length - 2];
      ctx.quadraticCurveTo(prev.x * canvas.width, prev.y * canvas.height, last.x * canvas.width, last.y * canvas.height);
      ctx.stroke();
      ctx.restore();
    }

    // Laser pointer dot
    if (laserPosRef.current) {
      const { x, y } = laserPosRef.current;
      ctx.save();
      ctx.fillStyle = "#ef4444";
      ctx.shadowColor = "#ef4444";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(x * canvas.width, y * canvas.height, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }, []);

  // Core Drawing Coordinator (Works seamlessly for both Apple Pencil / Touch and Pointer events)
  const startDrawing = useCallback((clientX: number, clientY: number, rawPressure?: number) => {
    isDrawingRef.current = true;
    const pt = getNormalizedCoords(clientX, clientY, rawPressure);

    if (tool === "laser") {
      laserPosRef.current = pt;
      transportRef.current?.sendToDesktop({ type: "LASER_MOVE", point: pt });
      redrawCanvas();
      return;
    }

    if (tool === "eraser") {
      const remaining = localStrokesRef.current.filter((s) => {
        return !s.points.some(
          (p) => Math.hypot(p.x - pt.x, p.y - pt.y) < Math.max(0.04, (s.width / 1920) * 3)
        );
      });
      if (remaining.length !== localStrokesRef.current.length) {
        localStrokesRef.current = remaining;
        redrawCanvas();
      }
      transportRef.current?.sendToDesktop({
        type: "STROKE_START",
        point: pt,
        color: "#000000",
        width: strokeWidth * 2,
        tool: "eraser",
      });
      return;
    }

    const strokeColor = tool === "highlighter" ? `${color}66` : color;
    const effectiveWidth = tool === "highlighter" ? strokeWidth * 2.8 : strokeWidth;

    const newStroke: Stroke = {
      id: generateUUID(),
      startMs: 0,
      endMs: null,
      color: strokeColor,
      width: effectiveWidth,
      points: [pt],
    };

    currentLocalStrokeRef.current = newStroke;
    redrawCanvas();

    transportRef.current?.sendToDesktop({
      type: "STROKE_START",
      point: pt,
      color: strokeColor,
      width: effectiveWidth,
      tool,
    });
  }, [tool, color, strokeWidth, getNormalizedCoords, redrawCanvas]);

  const moveDrawing = useCallback((clientX: number, clientY: number, rawPressure?: number) => {
    if (!isDrawingRef.current) return;

    if (tool === "laser") {
      const pt = getNormalizedCoords(clientX, clientY, rawPressure);
      laserPosRef.current = pt;
      transportRef.current?.sendToDesktop({ type: "LASER_MOVE", point: pt });
      redrawCanvas();
      return;
    }

    if (tool === "eraser") {
      const pt = getNormalizedCoords(clientX, clientY, rawPressure);
      const remaining = localStrokesRef.current.filter((s) => {
        return !s.points.some(
          (p) => Math.hypot(p.x - pt.x, p.y - pt.y) < Math.max(0.04, (s.width / 1920) * 3)
        );
      });
      if (remaining.length !== localStrokesRef.current.length) {
        localStrokesRef.current = remaining;
        redrawCanvas();
      }
      transportRef.current?.sendToDesktop({
        type: "STROKE_POINTS",
        points: [pt],
      });
      return;
    }

    if (!currentLocalStrokeRef.current) return;

    const pt = getNormalizedCoords(clientX, clientY, rawPressure);
    currentLocalStrokeRef.current.points.push(pt);
    redrawCanvas();

    transportRef.current?.sendToDesktop({
      type: "STROKE_POINTS",
      points: [pt],
    });
  }, [tool, getNormalizedCoords, redrawCanvas]);

  const endDrawing = useCallback(() => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    if (tool === "laser") {
      laserPosRef.current = null;
      transportRef.current?.sendToDesktop({ type: "LASER_MOVE", point: null });
      redrawCanvas();
      return;
    }

    if (currentLocalStrokeRef.current) {
      localStrokesRef.current.push(currentLocalStrokeRef.current);
      currentLocalStrokeRef.current = null;
      redrawCanvas();
      transportRef.current?.sendToDesktop({ type: "STROKE_END" });
    }
  }, [tool, redrawCanvas]);

  // Keep latest drawing coordinators in refs for native event handlers
  const drawingRef = useRef({ start: startDrawing, move: moveDrawing, end: endDrawing });
  drawingRef.current = { start: startDrawing, move: moveDrawing, end: endDrawing };

  // Attach native Touch and Pointer listeners directly to the Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let touchActive = false;

    // iPad Touch & Apple Pencil native listeners (calling preventDefault cancels Safari gesture engine)
    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      touchActive = true;
      if (e.touches.length > 0) {
        const t = e.touches[0];
        const force = (t as any).force || 0.5;
        drawingRef.current.start(t.clientX, t.clientY, force);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      if (e.touches.length > 0) {
        const t = e.touches[0];
        const force = (t as any).force || 0.5;
        drawingRef.current.move(t.clientX, t.clientY, force);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      e.preventDefault();
      drawingRef.current.end();
      setTimeout(() => {
        touchActive = false;
      }, 50);
    };

    const onTouchCancel = (e: TouchEvent) => {
      e.preventDefault();
      drawingRef.current.end();
      touchActive = false;
    };

    // Pointer listeners for desktop mouse
    const onPointerDown = (e: PointerEvent) => {
      if (touchActive || (e.pointerType === "mouse" && e.button !== 0)) return;
      drawingRef.current.start(e.clientX, e.clientY, e.pressure);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (touchActive) return;
      drawingRef.current.move(e.clientX, e.clientY, e.pressure);
    };

    const onPointerUp = () => {
      if (touchActive) return;
      drawingRef.current.end();
    };

    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd, { passive: false });
    canvas.addEventListener("touchcancel", onTouchCancel, { passive: false });

    canvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    return () => {
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEnd);
      canvas.removeEventListener("touchcancel", onTouchCancel);

      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, []);

  // Toolbar actions
  const handleUndo = useCallback(() => {
    localStrokesRef.current.pop();
    redrawCanvas();
    transportRef.current?.sendToDesktop({ type: "STROKE_UNDO" });
  }, [redrawCanvas]);

  const handleClear = useCallback(() => {
    localStrokesRef.current = [];
    currentLocalStrokeRef.current = null;
    redrawCanvas();
    transportRef.current?.sendToDesktop({ type: "STROKE_CLEAR" });
  }, [redrawCanvas]);

  const handlePrevSlide = useCallback(() => {
    transportRef.current?.sendToDesktop({ type: "SLIDE_NAV", dir: "prev" });
  }, []);

  const handleNextSlide = useCallback(() => {
    transportRef.current?.sendToDesktop({ type: "SLIDE_NAV", dir: "next" });
  }, []);

  const handleRefreshScreen = useCallback(() => {
    setIsSyncingScreen(true);
    transportRef.current?.sendToDesktop({ type: "REFRESH_SCREEN_REQUEST" });
    setTimeout(() => setIsSyncingScreen(false), 2500);
  }, []);

  const handleSelectLayout = useCallback((layoutId: LayoutId) => {
    setActiveLayout(layoutId);
    transportRef.current?.sendToDesktop({ type: "LAYOUT_SELECT", layoutId });
  }, []);

  const handleUploadSlideImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setSlideImageUrl(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const formatTimecode = (totalMs: number) => {
    const s = Math.floor(totalMs / 1000) % 60;
    const m = Math.floor(totalMs / 60000);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="fixed inset-0 w-screen h-screen bg-[#030712] overflow-hidden flex flex-col select-none touch-none font-sans">
      {/* Hidden file input for slide image upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleUploadSlideImage}
      />

      {/* Top Tablet Header Bar */}
      <header className="h-12 px-4 bg-[#0b1120]/95 backdrop-blur-md border-b border-slate-800 flex items-center justify-between text-white shrink-0 z-30">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-500 to-indigo-500 flex items-center justify-center text-xs font-black shadow-sm">
            E
          </div>
          <span className="text-xs font-bold tracking-wide">
            EduCast <span className="text-cyan-400">TABLET</span>
          </span>
          <span className="text-[11px] font-mono text-cyan-300 px-2 py-0.5 rounded bg-slate-900 border border-slate-700">
            {sessionId}
          </span>
        </div>

        {/* Center Live Recording Badge */}
        <div className="flex items-center gap-2">
          <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
            isRecording
              ? "bg-rose-950/80 text-rose-400 border border-rose-500/40 shadow-[0_0_12px_rgba(244,63,94,0.2)]"
              : "bg-slate-800/80 text-slate-400 border border-slate-700"
          }`}>
            <span className={`w-2 h-2 rounded-full ${isRecording ? "bg-rose-500 animate-pulse" : "bg-slate-500"}`} />
            <span>{isRecording ? "RECORDING" : "STANDBY"}</span>
            {isRecording && <span className="font-mono ml-1">{formatTimecode(elapsedMs)}</span>}
          </div>
        </div>

        {/* Right Status */}
        <div className="flex items-center gap-2 text-xs">
          <span className={`w-2.5 h-2.5 rounded-full ${connected ? "bg-emerald-400 animate-pulse ring-2 ring-emerald-950" : "bg-amber-400 animate-ping"}`} />
          <span className={`text-xs font-semibold ${connected ? "text-emerald-400" : "text-amber-400"}`}>
            {connected ? `Connected (${latency}ms)` : "Pairing..."}
          </span>
        </div>
      </header>

      {/* Main Canvas Presentation Viewport */}
      <main className="flex-1 relative flex items-center justify-center p-3 pb-20 overflow-hidden">
        {/* 16:9 Presentation Stage Card */}
        <div
          className={`relative w-full aspect-video max-h-full rounded-2xl overflow-hidden shadow-2xl transition-all ${
            canvasMode === "slide"
              ? "bg-[#0f172a] border border-cyan-500/30"
              : canvasMode === "blackboard"
              ? "bg-[#0b131e] border border-slate-800"
              : canvasMode === "whiteboard"
              ? "bg-[#f8fafc] border border-slate-300"
              : "bg-[#0b131e] border border-cyan-900/40"
          }`}
          style={{
            backgroundImage:
              canvasMode === "grid"
                ? "linear-gradient(to right, rgba(56,189,248,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.12) 1px, transparent 1px)"
                : undefined,
            backgroundSize: canvasMode === "grid" ? "32px 32px" : undefined,
          }}
        >
          {/* Background Image if uploaded or received from live Mac PPT */}
          {slideImageUrl && canvasMode === "slide" && (
            <img
              src={slideImageUrl}
              alt="Slide Presentation"
              className={`absolute inset-0 w-full h-full pointer-events-none select-none z-0 bg-black/80 ${
                fitMode === "cover" ? "object-cover" : "object-contain"
              }`}
              onError={() => {
                console.warn("Could not load slide image from Mac");
              }}
            />
          )}

          {/* Floating Top Slide Header Bar (Always accessible on iPad) */}
          <div className="absolute top-0 inset-x-0 p-3 flex items-center justify-between z-20 pointer-events-none bg-gradient-to-b from-[#0b1120]/80 via-[#0b1120]/40 to-transparent">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded bg-cyan-500/20 text-cyan-400 font-mono font-bold text-xs border border-cyan-500/30 backdrop-blur-md">
                SLIDE {slideIndex} OF {Math.max(slideIndex, totalSlides)}
              </span>
              <span className="text-xs font-semibold text-white/90 drop-shadow-md truncate max-w-[200px] sm:max-w-md">
                {slideTitle || `Lesson Slide #${slideIndex}`}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Content Source
              </span>
            </div>

            <div className="flex items-center gap-2 pointer-events-auto">
              {/* Fit Mode Toggle */}
              {slideImageUrl && (
                <button
                  onClick={() => setFitMode((m) => (m === "contain" ? "cover" : "contain"))}
                  className="px-2 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-xs text-slate-300 border border-slate-700 font-medium backdrop-blur-md transition-colors"
                  title="Toggle between aspect-fit and full-bleed screen fill"
                >
                  {fitMode === "cover" ? "Full Fill" : "Fit"}
                </button>
              )}

              {/* Sync Mac Screen / PPT Button */}
              <button
                onClick={handleRefreshScreen}
                disabled={isSyncingScreen}
                className="px-2.5 py-1 rounded-lg bg-cyan-600/90 hover:bg-cyan-500 text-xs text-white border border-cyan-400/40 font-semibold shadow-md flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-60"
                title="Capture live PowerPoint / Keynote / Content window from Mac"
              >
                <svg
                  className={`w-3.5 h-3.5 ${isSyncingScreen ? "animate-spin" : ""}`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
                </svg>
                <span>{isSyncingScreen ? "Syncing..." : "Sync Mac PPT"}</span>
              </button>

              {/* Load Local Slide Image Button */}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-xs text-slate-300 border border-slate-700 font-medium backdrop-blur-md transition-colors"
                title="Load an image file directly from this iPad"
              >
                Upload Slide
              </button>

              {slideImageUrl && (
                <button
                  onClick={() => setSlideImageUrl(null)}
                  className="px-2 py-1 rounded-lg bg-slate-900/80 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-700 text-xs"
                  title="Remove background slide"
                >
                  Clear BG
                </button>
              )}
            </div>
          </div>

          {/* Central lecture placeholder only when in 'slide' mode and no image loaded */}
          {canvasMode === "slide" && !slideImageUrl && (
            <div className="absolute inset-0 p-8 flex flex-col justify-center items-center select-none pointer-events-none z-0">
              {scriptText ? (
                <div className="max-w-2xl bg-slate-900/70 backdrop-blur-md p-6 rounded-2xl border border-white/10 text-left">
                  <div className="text-[10px] font-mono text-amber-400 font-bold uppercase tracking-wider mb-2">
                    Lecture Talking Points
                  </div>
                  <div className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {scriptText}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 text-slate-400 opacity-70">
                  <svg className="w-14 h-14 text-cyan-400/50" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="2" y="3" width="20" height="14" rx="2" />
                    <line x1="8" y1="21" x2="16" y2="21" />
                    <line x1="12" y1="17" x2="12" y2="21" />
                  </svg>
                  <p className="text-base font-semibold text-slate-200">Live Chalkboard & Slide Canvas</p>
                  <p className="text-xs text-slate-400 max-w-sm text-center">
                    Write directly here with Apple Pencil or finger. Tap <strong className="text-cyan-300">"Sync Mac PPT"</strong> above to show your Mac screen.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* High-Resolution Apple Pencil Touch Canvas */}
          <canvas
            ref={canvasRef}
            width={1920}
            height={1080}
            className="absolute inset-0 w-full h-full cursor-crosshair touch-none z-10"
          />
        </div>

        {/* Private Speaker Notes Sheet (Visible only on iPad) */}
        {notesOpen && (
          <aside className="absolute right-4 top-4 bottom-24 w-80 bg-[#0f172a]/95 backdrop-blur-xl border border-amber-500/30 rounded-2xl p-4 shadow-2xl flex flex-col z-30 text-white animate-in slide-in-from-right-4 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2 text-amber-400 text-xs font-bold">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
                <span>Private Speaker Notes</span>
              </div>
              <button
                onClick={() => setNotesOpen(false)}
                className="w-6 h-6 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center text-xs"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-3 text-xs leading-relaxed text-slate-300 font-sans">
              {scriptText ? (
                <div className="whitespace-pre-wrap">{scriptText}</div>
              ) : (
                <p className="text-slate-500 italic text-center mt-12">
                  No script text loaded. Add notes or teleprompter script in EduCast Studio.
                </p>
              )}
            </div>
            <div className="text-[10px] text-slate-500 border-t border-slate-800/80 pt-2 text-center">
              Only visible on this tablet • Never shown to students
            </div>
          </aside>
        )}
      </main>

      {/* Ergonomic Bottom Toolbar */}
      <CompanionToolbar
        tool={tool}
        onSelectTool={setTool}
        color={color}
        onSelectColor={setColor}
        strokeWidth={strokeWidth}
        onSelectStrokeWidth={setStrokeWidth}
        canvasMode={canvasMode}
        onChangeCanvasMode={setCanvasMode}
        slideIndex={slideIndex}
        totalSlides={totalSlides}
        onPrevSlide={handlePrevSlide}
        onNextSlide={handleNextSlide}
        activeLayout={activeLayout}
        onSelectLayout={handleSelectLayout}
        onUndo={handleUndo}
        onClear={handleClear}
        onToggleNotes={() => setNotesOpen((prev) => !prev)}
        hasNotes={Boolean(scriptText)}
        notesOpen={notesOpen}
      />
    </div>
  );
}
