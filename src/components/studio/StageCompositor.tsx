import { memo, useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import NativeStagePreview from "../preview/NativeStagePreview";
import DirectorDock from "./DirectorDock";
import { useDrawing } from "../../store/useDrawing";
import { useLayout } from "../../store/useLayout";
import { useSlidesStore } from "../../store/useSlidesStore";
import { setNativeSpotlight, setPrompterVisible } from "../../services/nativeDevices";
import { usePrompterWindow } from "../../store/usePrompterWindow";
import CameraSwitcher from "./CameraSwitcher";
import "./studio-stage.css";
import { useRecording } from "../../store/useRecording";
import { useCaptions, parseScriptSlideSections } from "../../store/useCaptions";
import { useCompanionBridge } from "../../store/useCompanionBridge";
import { getStampShapes } from "../../utils/stampShapes";
import type { Stroke } from "../../types";

const toPx = (p: { x: number; y: number }, w: number, h: number) => ({
  x: p.x <= 1 ? p.x * w : p.x,
  y: p.y <= 1 ? p.y * h : p.y,
});

function setStrokeStyle(ctx: CanvasRenderingContext2D, s: Stroke) {
  ctx.strokeStyle = s.color;
  ctx.lineWidth = s.width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
}

function drawDot(ctx: CanvasRenderingContext2D, s: Stroke, x: number, y: number) {
  ctx.beginPath();
  ctx.arc(x, y, s.width * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = s.color;
  ctx.fill();
}

/** Full render of one stroke (midpoint quadratic spline). */
function drawStrokeFull(ctx: CanvasRenderingContext2D, s: Stroke, w: number, h: number) {
  if (!s.points || s.points.length === 0) return;
  setStrokeStyle(ctx, s);
  const pts = s.points.map((p) => toPx(p, w, h));
  if (pts.length === 1) return drawDot(ctx, s, pts[0].x, pts[0].y);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.stroke();
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) * 0.5, (pts[i].y + pts[i + 1].y) * 0.5);
  }
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  ctx.quadraticCurveTo(prev.x, prev.y, last.x, last.y);
  ctx.stroke();
}

/**
 * Draws only what the points added since `from` (count already drawn) change:
 * the smooth spline segments that became final, plus a provisional tail to the
 * newest point. The committed stroke is re-rendered exactly by drawStrokeFull.
 */
function drawStrokeIncremental(ctx: CanvasRenderingContext2D, s: Stroke, from: number, w: number, h: number) {
  const n = s.points.length;
  if (n === 0 || n === from) return;
  if (n <= 2 || from < 1) {
    // Tiny strokes: cheap enough to redo in full (no cache clear needed, same pixels).
    drawStrokeFull(ctx, s, w, h);
    return;
  }
  setStrokeStyle(ctx, s);
  const pt = (i: number) => toPx(s.points[i], w, h);
  const mid = (i: number) => {
    const a = pt(i);
    const b = pt(i + 1);
    return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
  };
  // Final segments: i in [max(1, from-1), n-2], each from mid(i-1) (or p0) via p[i] to mid(i).
  ctx.beginPath();
  const first = Math.max(1, from - 1);
  const start = first === 1 ? pt(0) : mid(first - 1);
  ctx.moveTo(start.x, start.y);
  for (let i = first; i < n - 1; i++) {
    const c = pt(i);
    const m = mid(i);
    ctx.quadraticCurveTo(c.x, c.y, m.x, m.y);
  }
  // Provisional tail from the last midpoint to the newest point.
  const prev = pt(n - 2);
  const last = pt(n - 1);
  ctx.quadraticCurveTo(prev.x, prev.y, last.x, last.y);
  ctx.stroke();
}

interface StageCompositorProps {
  onNotify: (message: string) => void;
  activeLowerThird: {
    visible: boolean;
    tag: string;
    title: string;
    sub: string;
  };
  activeFormulaBanner: {
    visible: boolean;
    formula: string;
    desc: string;
  };
  activeMediaOverlay: { visible: boolean; url: string; path?: string; name: string } | null;
  onCloseMediaOverlay: () => void;
  onPrevSlide: () => void;
  onNextSlide: () => void;
  onRequestScript?: () => void;
}

function StageCompositor({
  onNotify,
  activeLowerThird,
  activeFormulaBanner,
  activeMediaOverlay,
  onCloseMediaOverlay,
  onPrevSlide,
  onNextSlide,
  onRequestScript,
}: StageCompositorProps) {
  const { activeLayout, setLayout } = useLayout(
    useShallow((s) => ({ activeLayout: s.activeLayout, setLayout: s.setLayout }))
  );
  const activeSlideIndex = useSlidesStore((s) => s.activeSlideIndex);
  const isRecording = useRecording((s) => s.state === "recording");
  const scriptText = useCaptions((s) => s.scriptText);
  const totalSlides = useMemo(() => {
    if (!/\[Slide\s*\d+/i.test(scriptText)) return 0;
    return Math.max(0, ...parseScriptSlideSections(scriptText).map((x) => x.slideIndex));
  }, [scriptText]);
  const laserPoint = useCompanionBridge((s) => s.laserPoint);

  // Drawing state
  const {
    enabled: drawingEnabled,
    tool: drawingTool,
    pendingStamp,
    setEnabled: setDrawingEnabled,
    setTool: setDrawingTool,
    setPendingStamp,
    startStroke,
    endStroke,
    placeStamp,
    clearStrokes,
  } = useDrawing(
    useShallow((s) => ({
      enabled: s.enabled,
      tool: s.tool,
      pendingStamp: s.pendingStamp,
      setEnabled: s.setEnabled,
      setTool: s.setTool,
      setPendingStamp: s.setPendingStamp,
      startStroke: s.startStroke,
      endStroke: s.endStroke,
      placeStamp: s.placeStamp,
      clearStrokes: s.clearStrokes,
    }))
  );

  // Dynamic Region Zoom (Z) state
  const [isZoomed, setIsZoomed] = useState(false);
  const [zoomScale, setZoomScale] = useState(1.8);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });
  const [zoomTargetLabel, setZoomTargetLabel] = useState("Cursor Origin");

  // Spotlight (S) state
  const [spotlightActive, setSpotlightActive] = useState(false);
  // Cursor position feeds only CSS vars + spotlight/zoom origin reads, so it
  // lives in a ref and is written straight to the monitor element's style.
  const mousePosRef = useRef({ x: 50, y: 50 });

  // Eye Prompter (P) state — owned by usePrompterWindow (separate always-on-top window)
  const eyePrompterOpen = usePrompterWindow((s) => s.open);

  const [pipVisible, setPipVisible] = useState(true);

  // Pointer-move points are buffered and flushed to the store once per frame
  // (appendPoints copies the stroke's point array each call).
  const pendingPointsRef = useRef<{ x: number; y: number; pressure?: number }[]>([]);
  const pointsRafRef = useRef<number | null>(null);
  const flushPoints = useCallback(() => {
    if (pointsRafRef.current != null) {
      cancelAnimationFrame(pointsRafRef.current);
      pointsRafRef.current = null;
    }
    const pts = pendingPointsRef.current;
    if (pts.length === 0) return;
    pendingPointsRef.current = [];
    useDrawing.getState().appendPoints(pts);
  }, []);
  useEffect(() => () => {
    if (pointsRafRef.current != null) cancelAnimationFrame(pointsRafRef.current);
  }, []);

  // Canvas ref
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const monitorRef = useRef<HTMLDivElement>(null);
  const lastSpotlightSyncRef = useRef(0);

  // The spotlight dim mask is drawn into the same native overlay as ink
  // (see StageCompositor's architecture note on the native camera surface
  // painting over any DOM-only effect) — push it on toggle, and clear it on
  // toggle-off / unmount so it never gets stuck dimmed.
  useEffect(() => {
    if (!spotlightActive) {
      setNativeSpotlight(false).catch(() => {});
      return;
    }
    setNativeSpotlight(true, mousePosRef.current.x / 100, mousePosRef.current.y / 100).catch(() => {});
    return () => {
      setNativeSpotlight(false).catch(() => {});
    };
    // Only re-push on toggle; handleMouseMove throttles per-move updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotlightActive]);

  const effectBadge = isZoomed
    ? `ZOOM: ${zoomTargetLabel.toUpperCase()}`
    : spotlightActive
    ? "SPOTLIGHT ACTIVE"
    : null;

  // Handle Mouse movement for Dynamic Region Zoom & Spotlight
  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const monitor = monitorRef.current;
      if (!monitor) return;
      const rect = monitor.getBoundingClientRect();
      const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      mousePosRef.current = { x: xPct, y: yPct };
      monitor.style.setProperty("--mouse-x", `${xPct}%`);
      monitor.style.setProperty("--mouse-y", `${yPct}%`);

      if (isZoomed && zoomTargetLabel === "Cursor Origin") {
        setZoomOrigin({ x: xPct, y: yPct });
      }

      if (spotlightActive) {
        const now = performance.now();
        if (now - lastSpotlightSyncRef.current >= 35) {
          lastSpotlightSyncRef.current = now;
          setNativeSpotlight(true, xPct / 100, yPct / 100).catch(() => {});
        }
      }
    },
    [isZoomed, zoomTargetLabel, spotlightActive]
  );

  // Canvas drawing coords
  const getCanvasCoords = useCallback((e: { clientX: number; clientY: number; pressure?: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0, pressure: 0.5 };
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y, pressure: e.pressure || 0.5 };
  }, []);

  // Drawing is layered: committed strokes are rasterised into an offscreen
  // cache only when the `strokes` array changes; the visible canvas is cache +
  // the in-progress stroke (+ laser dot). While drawing, each store update
  // (one per rAF flush) only strokes the segments added since the last drawn
  // point. Anything that can't be incremental (undo/clear/erase/laser) falls
  // back to a full compose.
  const cacheRef = useRef<HTMLCanvasElement | null>(null);
  const cachedStrokesRef = useRef<Stroke[] | null>(null);
  // Points of the current stroke already on the live canvas (0 = none).
  const lastDrawnIndexRef = useRef(0);
  const currentStrokeIdRef = useRef<string | null>(null);

  const composeAll = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { strokes: committed, currentStroke: cur } = useDrawing.getState();
    if (!cacheRef.current) cacheRef.current = document.createElement("canvas");
    const cache = cacheRef.current;
    if (cache.width !== canvas.width || cache.height !== canvas.height) {
      cache.width = canvas.width;
      cache.height = canvas.height;
      cachedStrokesRef.current = null;
    }
    if (cachedStrokesRef.current !== committed) {
      const cctx = cache.getContext("2d");
      if (cctx) {
        cctx.clearRect(0, 0, cache.width, cache.height);
        for (const s of committed) drawStrokeFull(cctx, s, cache.width, cache.height);
      }
      cachedStrokesRef.current = committed;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(cache, 0, 0);
    if (cur) {
      drawStrokeFull(ctx, cur, canvas.width, canvas.height);
      lastDrawnIndexRef.current = cur.points.length;
      currentStrokeIdRef.current = cur.id;
    } else {
      lastDrawnIndexRef.current = 0;
      currentStrokeIdRef.current = null;
    }
    const laser = useCompanionBridge.getState().laserPoint;
    if (laser) {
      ctx.save();
      ctx.fillStyle = "#ef4444";
      ctx.shadowColor = "#ef4444";
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(laser.x * canvas.width, laser.y * canvas.height, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }, []);

  useEffect(() => {
    composeAll();
    return useDrawing.subscribe((state, prev) => {
      const cur = state.currentStroke;
      if (state.strokes !== prev.strokes || cur === null) {
        composeAll();
        return;
      }
      if (cur === prev.currentStroke) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      const sameStroke = currentStrokeIdRef.current === cur.id;
      if (!sameStroke || useCompanionBridge.getState().laserPoint || lastDrawnIndexRef.current > cur.points.length) {
        composeAll();
        return;
      }
      drawStrokeIncremental(ctx, cur, lastDrawnIndexRef.current, canvas.width, canvas.height);
      lastDrawnIndexRef.current = cur.points.length;
    });
  }, [composeAll]);

  // Laser dot moves independently of ink.
  useEffect(() => {
    composeAll();
  }, [laserPoint, composeAll]);

  // Toggle Dynamic Region Zoom
  const toggleZoom = useCallback(() => {
    const next = !isZoomed;
    setIsZoomed(next);
    if (next) {
      setZoomOrigin(mousePosRef.current);
      setZoomTargetLabel("Cursor Origin");
      onNotify(`Dynamic Zoom Active (${zoomScale}x) [Z]`);
    } else {
      onNotify("Dynamic Zoom Reset");
    }
  }, [isZoomed, zoomScale, onNotify]);

  // Apply Preset Zoom targets
  const handleZoomPreset = useCallback(
    (x: number, y: number, label: string) => {
      setIsZoomed(true);
      setZoomOrigin({ x, y });
      setZoomTargetLabel(label);
      onNotify(`Focused on ${label}`);
    },
    [onNotify]
  );

  // Toggle Spotlight
  const toggleSpotlight = useCallback(() => {
    const next = !spotlightActive;
    setSpotlightActive(next);
    onNotify(next ? "Spotlight Active [S]" : "Spotlight Off");
  }, [spotlightActive, onNotify]);

  // Eye Prompter: a separate always-on-top window renders the script (a DOM
  // overlay would be hidden behind the native camera surface, and a second
  // window is never part of the libobs scene, so it's never recorded).
  // usePrompterSync mirrors the script/scroll state into it. If the window
  // can't be created, usePrompterWindow falls back to the compact native strip.
  // Also jumps the sidebar to the Script tab, for editing.
  const toggleEyePrompter = useCallback(() => {
    const next = !usePrompterWindow.getState().open;
    void usePrompterWindow.getState().toggle();
    if (next) onRequestScript?.();
    onNotify(next ? "Eye-Level Prompter Active [P]" : "Prompter Closed");
  }, [onRequestScript, onNotify]);

  useEffect(() => {
    return () => {
      // Unmount: the native fallback strip must never stay stuck on screen.
      if (usePrompterWindow.getState().mode === "native") {
        setPrompterVisible(false).catch(() => {});
        usePrompterWindow.setState({ open: false, mode: null });
      }
    };
  }, []);

  // Keyboard shortcuts for Spotlight (S), Zoom (Z), Eye Prompter (P) — the
  // HUD buttons advertise these but nothing ever listened for them, since
  // the toggle handlers live here while the global hotkey listener is up in
  // SoloStudioWorkspace and has no access to them.
  const toggleAnnotate = useCallback(() => {
    const next = !useDrawing.getState().enabled;
    setDrawingEnabled(next);
    if (next) setDrawingTool("pen");
    onNotify(next ? "Inking Mode Active" : "Inking Disabled");
  }, [setDrawingEnabled, setDrawingTool, onNotify]);

  const togglePip = useCallback(() => {
    const next = !pipVisible;
    setPipVisible(next);
    if (!next && activeLayout === 1) {
      setLayout(4);
      onNotify("Camera PiP Hidden (Slides Only)");
    } else if (next && activeLayout === 4) {
      setLayout(1);
      onNotify("Camera PiP Shown");
    } else {
      onNotify(next ? "Camera PiP Visible" : "Camera PiP Muted");
    }
  }, [pipVisible, activeLayout, setLayout, onNotify]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key.toLowerCase() === "a") {
        toggleAnnotate();
      } else if (e.key.toLowerCase() === "s") {
        toggleSpotlight();
      } else if (e.key.toLowerCase() === "z") {
        toggleZoom();
      } else if (e.key.toLowerCase() === "p") {
        toggleEyePrompter();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleAnnotate, toggleSpotlight, toggleZoom, toggleEyePrompter]);

  const slideLabel = `Slide ${activeSlideIndex}${totalSlides > 0 ? ` of ${totalSlides}` : ""}`;

  return (
    <section className="center-stage">
      <div className="stage-col-scroll">
        <div className="stage-col">
          <div className="stage-tools-row">
          <div className="stage-tools">
            <button
              type="button"
              className={`stage-tool ${drawingEnabled ? "active" : ""}`}
              onClick={toggleAnnotate}
              title="Write directly over live stage (A)"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /></svg>
              <span>Annotate</span>
              <kbd>A</kbd>
            </button>
            <button
              type="button"
              className={`stage-tool ${spotlightActive ? "active" : ""}`}
              onClick={toggleSpotlight}
              title="Dim screen and highlight cursor area (S)"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="4" /></svg>
              <span>Spotlight</span>
              <kbd>S</kbd>
            </button>
            <button
              type="button"
              className={`stage-tool ${isZoomed ? "active" : ""}`}
              onClick={toggleZoom}
              title="Dynamic Region Zoom (Z)"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /><line x1="11" y1="8" x2="11" y2="14" /><line x1="8" y1="11" x2="14" y2="11" /></svg>
              <span>Zoom</span>
              <kbd>Z</kbd>
            </button>
            <button
              type="button"
              className={`stage-tool ${eyePrompterOpen ? "active" : ""}`}
              onClick={toggleEyePrompter}
              title="Teleprompter window (P)"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" /></svg>
              <span>Prompter</span>
              <kbd>P</kbd>
            </button>
            <span className="stage-tools-sep" />
            <button
              type="button"
              className={`stage-tool ${""}`}
              onClick={() => {
                clearStrokes();
                onNotify("Cleared All Ink");
              }}
              title="Wipe all ink"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /></svg>
              <span>Clear</span>
              
            </button>
            <button
              type="button"
              className={`stage-tool ${pipVisible ? "active" : ""}`}
              onClick={togglePip}
              title="Show/Hide Camera PiP (Q)"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M23 7l-7 5 7 5V7z" /><rect x="1" y="5" width="15" height="14" rx="2" /></svg>
              <span>Cam</span>
              <kbd>Q</kbd>
            </button>
          </div>
          <CameraSwitcher onNotify={onNotify} />
          </div>

        {/* FLOATING DYNAMIC REGION ZOOM RETICLE HUD */}
        {isZoomed && (
          <div className="zoom-hud-reticle stage-zoom-hud show">
            <div className="flex items-center gap-1.5 font-bold text-cyan-400">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <span>Region Zoom ({zoomScale}x)</span>
            </div>
            <div className="h-3 w-px bg-white/10" />
            <span className="text-slate-400 text-[10px]">Focus Target:</span>
            <button
              className={`zoom-preset-btn ${zoomTargetLabel === "Cursor Origin" ? "active" : ""}`}
              onClick={() => {
                setZoomTargetLabel("Cursor Origin");
                setZoomOrigin(mousePosRef.current);
              }}
            >
              Follow Cursor
            </button>
            <button
              className="zoom-preset-btn"
              onClick={() => handleZoomPreset(30, 40, "Center Left")}
            >
              Center Left
            </button>
            <button
              className="zoom-preset-btn"
              onClick={() => handleZoomPreset(70, 40, "Center Right")}
            >
              Center Right
            </button>
            <div className="h-3 w-px bg-white/10" />
            <span className="text-slate-400 text-[10px]">Scale:</span>
            <button
              className={`zoom-preset-btn ${zoomScale === 1.4 ? "active" : ""}`}
              onClick={() => setZoomScale(1.4)}
            >
              1.4x
            </button>
            <button
              className={`zoom-preset-btn ${zoomScale === 1.8 ? "active" : ""}`}
              onClick={() => setZoomScale(1.8)}
            >
              1.8x
            </button>
            <button
              className={`zoom-preset-btn ${zoomScale === 2.2 ? "active" : ""}`}
              onClick={() => setZoomScale(2.2)}
            >
              2.2x
            </button>
            <div className="h-3 w-px bg-white/10" />
            <button
              className="zoom-preset-btn !text-red-400"
              onClick={toggleZoom}
            >
              ✕ Exit (Z)
            </button>
          </div>
        )}
          {/* 16:9 BROADCAST MONITOR STAGE — outline sits outside the native-painted rect */}
          <div className={`stage-frame ${isRecording ? "is-rec" : ""}`}>
        {/* 16:9 BROADCAST MONITOR STAGE */}
        <div
          ref={monitorRef}
          className={`broadcast-monitor ${isZoomed ? "zoomed" : ""}`}
          style={{
            ["--zoom-origin-x" as any]: `${zoomOrigin.x}%`,
            ["--zoom-origin-y" as any]: `${zoomOrigin.y}%`,
            ["--zoom-scale" as any]: zoomScale,
          }}
          onMouseMove={handleMouseMove}
        >
          {/* PRISTINE NATIVE OBS NSVIEW SURFACE - Clean video capture, NO dummy text! */}
          <div className="absolute inset-0 z-0 bg-[#090d16] flex items-center justify-center">
            <NativeStagePreview recomputeSignal={`${isZoomed}:${Math.round(zoomOrigin.x)}:${Math.round(zoomOrigin.y)}:${zoomScale}`} />
          </div>

          {/* Active-effect status badge */}
          {effectBadge && (
            <div className="absolute top-4 right-4 z-20 px-2.5 py-1 rounded-full bg-black/75 backdrop-blur-md border border-cyan-400/40 shadow-xl text-[11px] font-mono font-bold text-cyan-400 select-none">
              {effectBadge}
            </div>
          )}

          {/* LAYER 1: STAGED MEDIA ASSET OVERLAY */}
          {activeMediaOverlay?.visible && (
            <div className="diagram-callout-overlay" style={{ maxWidth: 380 }}>
              <div className="callout-header">
                <span className="truncate">{activeMediaOverlay.name}</span>
                <button className="callout-close" onClick={onCloseMediaOverlay}>✕</button>
              </div>
              <div className="p-2 flex items-center justify-center max-h-72 overflow-hidden bg-black/60 rounded">
                <img
                  src={activeMediaOverlay.url}
                  alt={activeMediaOverlay.name}
                  className="max-h-64 max-w-full object-contain rounded shadow-lg"
                />
              </div>
            </div>
          )}

          {/* LAYER 2: TRANSPARENT IN-SLIDE DRAWING CANVAS */}
          <canvas
            ref={canvasRef}
            width={1920}
            height={1080}
            id="drawingCanvas"
            className={`absolute inset-0 w-full h-full z-30 ${
              drawingEnabled ? "pointer-events-auto cursor-crosshair" : "pointer-events-none"
            }`}
            onPointerDown={(e) => {
              if (!drawingEnabled) return;
              const c = getCanvasCoords(e);
              if (drawingTool === "stamp" && pendingStamp) {
                const stampSizePx = 60;
                const shapes = getStampShapes(pendingStamp, stampSizePx).map((shape) =>
                  shape.map((p) => ({ x: p.x / 1920, y: p.y / 1080 }))
                );
                placeStamp(c, shapes);
                // One-shot: back to the pen so a stray click doesn't stamp again.
                setPendingStamp(null);
                setDrawingTool("pen");
                return;
              }
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch (_) {}
              startStroke(c);
            }}
            onPointerMove={(e) => {
              if (!drawingEnabled) return;
              // Leverage hardware coalesced events (stylus / high polling mouse) so strokes never drop points
              const coalesced = (e.nativeEvent as any)?.getCoalescedEvents?.() as PointerEvent[] | undefined;
              if (coalesced && coalesced.length > 0) {
                for (const pe of coalesced) pendingPointsRef.current.push(getCanvasCoords(pe));
              } else {
                pendingPointsRef.current.push(getCanvasCoords(e));
              }
              if (pointsRafRef.current == null) {
                pointsRafRef.current = requestAnimationFrame(() => {
                  pointsRafRef.current = null;
                  flushPoints();
                });
              }
            }}
            onPointerUp={(e) => {
              if (!drawingEnabled) return;
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch (_) {}
              flushPoints();
              endStroke();
            }}
            onPointerCancel={(e) => {
              if (!drawingEnabled) return;
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch (_) {}
              flushPoints();
              endStroke();
            }}
          />

          {/* LAYER 3: LOWER-THIRD BROADCAST BANNERS (Active only when pushed) */}
          {activeLowerThird.visible && (
            <div className="lower-third-banner">
              <span className="banner-tag">{activeLowerThird.tag}</span>
              <div className="banner-title">{activeLowerThird.title}</div>
              <div className="banner-sub">{activeLowerThird.sub}</div>
            </div>
          )}

          {activeFormulaBanner.visible && (
            <div className="formula-banner">
              <span style={{ fontSize: 18 }}>💡</span>
              <div>
                <div className="font-bold text-xs text-amber-400">{activeFormulaBanner.desc}</div>
                <div className="text-xs text-white font-mono">{activeFormulaBanner.formula}</div>
              </div>
            </div>
          )}

          {/* LAYER 5: CURSOR SPOTLIGHT MASK — dev/browser fallback only; the
              real Tauri app dims via the native overlay (setNativeSpotlight
              above), since the native camera surface paints over this div. */}
          <div className={`spotlight-mask ${spotlightActive ? "active" : ""}`} />
        </div>
          </div>

          <div className="stage-nav">
            <span className="stage-nav-label">{slideLabel}</span>
            <div className="stage-nav-btns">
              <button
                type="button"
                className="stage-nav-btn"
                title="Previous Slide (Left Arrow)"
                aria-label="Previous slide"
                disabled={activeSlideIndex <= 1}
                onClick={onPrevSlide}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
              </button>
              <button
                type="button"
                className="stage-nav-btn"
                title="Next Slide (Right Arrow)"
                aria-label="Next slide"
                onClick={onNextSlide}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
              </button>
            </div>
          </div>

          <DirectorDock onNotify={onNotify} />
        </div>
      </div>
    </section>
  );
}

export default memo(StageCompositor);
