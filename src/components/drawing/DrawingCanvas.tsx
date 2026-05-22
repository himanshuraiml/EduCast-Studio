import { useEffect, useRef, useCallback } from "react";
import { useDrawing } from "../../store/useDrawing";

const PALETTE = [
  { label: "Red",    value: "#ef4444" },
  { label: "Orange", value: "#f97316" },
  { label: "Yellow", value: "#eab308" },
  { label: "Green",  value: "#22c55e" },
  { label: "Blue",   value: "#3b82f6" },
  { label: "Purple", value: "#a855f7" },
  { label: "White",  value: "#ffffff" },
  { label: "Black",  value: "#1a1a1a" },
];

const WIDTH_OPTIONS = [
  { label: "Thin",   value: 2 },
  { label: "Medium", value: 5 },
  { label: "Thick",  value: 10 },
  { label: "XL",     value: 18 },
];

export default function DrawingCanvas() {
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const isDrawing  = useRef(false);
  const lastPoint  = useRef<{ x: number; y: number } | null>(null);
  const undoStack  = useRef<ImageData[]>([]);

  const { enabled, tool, color, strokeWidth, setTool, setColor, setStrokeWidth, setCanvasEl } = useDrawing();

  // Register canvas element in store so PreviewCanvas can composite it each frame
  useEffect(() => {
    setCanvasEl(canvasRef.current);
    return () => setCanvasEl(null);
  }, [setCanvasEl]);

  // Set internal resolution to match recording output
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width  = 1280;
    canvas.height = 720;
  }, []);

  // Map CSS pointer coords → canvas pixel coords
  const getPos = useCallback((e: PointerEvent) => {
    const canvas = canvasRef.current!;
    const rect   = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width  / rect.width),
      y: (e.clientY - rect.top)  * (canvas.height / rect.height),
    };
  }, []);

  // Keyboard shortcuts while drawing is active
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!useDrawing.getState().enabled) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); undo(); }
      if (e.key === "p" || e.key === "P") useDrawing.getState().setTool("pen");
      if (e.key === "e" || e.key === "E") useDrawing.getState().setTool("eraser");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Pointer event handlers — reads live state so no stale closures
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    function onDown(e: PointerEvent) {
      const { enabled: on, tool: t, color: c, strokeWidth: sw } = useDrawing.getState();
      if (!on) return;
      e.preventDefault();
      canvas!.setPointerCapture(e.pointerId);

      const ctx = canvas!.getContext("2d")!;
      undoStack.current.push(ctx.getImageData(0, 0, canvas!.width, canvas!.height));
      if (undoStack.current.length > 30) undoStack.current.shift();

      isDrawing.current = true;
      const pos      = getPos(e);
      lastPoint.current = pos;

      // Draw a dot so a single tap/click leaves a mark
      const pressure = e.pressure > 0 ? e.pressure : 0.5;
      const radius   = t === "eraser" ? sw * 1.5 : (sw * (0.5 + pressure)) / 2;
      ctx.save();
      ctx.globalCompositeOperation = t === "eraser" ? "destination-out" : "source-over";
      ctx.fillStyle = t === "eraser" ? "rgba(0,0,0,1)" : c;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function onMove(e: PointerEvent) {
      const { enabled: on, tool: t, color: c, strokeWidth: sw } = useDrawing.getState();
      if (!on || !isDrawing.current) return;
      e.preventDefault();

      const ctx  = canvas!.getContext("2d")!;
      const pos  = getPos(e);
      const last = lastPoint.current;
      if (!last) return;

      const pressure  = e.pressure > 0 ? e.pressure : 0.5;
      const lineWidth = t === "eraser" ? sw * 3 : sw * (0.5 + pressure);

      ctx.save();
      ctx.globalCompositeOperation = t === "eraser" ? "destination-out" : "source-over";
      ctx.strokeStyle = t === "eraser" ? "rgba(0,0,0,1)" : c;
      ctx.lineWidth   = lineWidth;
      ctx.lineCap     = "round";
      ctx.lineJoin    = "round";
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      ctx.restore();

      lastPoint.current = pos;
    }

    function onUp() {
      isDrawing.current = false;
      lastPoint.current = null;
    }

    canvas.addEventListener("pointerdown",   onDown);
    canvas.addEventListener("pointermove",   onMove);
    canvas.addEventListener("pointerup",     onUp);
    canvas.addEventListener("pointercancel", onUp);

    return () => {
      canvas.removeEventListener("pointerdown",   onDown);
      canvas.removeEventListener("pointermove",   onMove);
      canvas.removeEventListener("pointerup",     onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };
  }, [getPos]);

  function undo() {
    const canvas   = canvasRef.current;
    const snapshot = undoStack.current.pop();
    if (!canvas || !snapshot) return;
    canvas.getContext("2d")!.putImageData(snapshot, 0, 0);
  }

  function clear() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    undoStack.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  return (
    <>
      {/* Transparent overlay canvas — captures pointer events only when drawing is enabled */}
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 w-full h-full z-10 ${
          enabled ? "cursor-crosshair" : "pointer-events-none"
        }`}
        style={{ touchAction: "none" }}
      />

      {/* Floating drawing toolbar — shown only when drawing mode is active */}
      {enabled && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-[#181818]/96 backdrop-blur-lg border border-[#c0c1ff]/15 rounded-2xl px-3 py-2 shadow-2xl select-none">

          {/* Tool: pen / eraser */}
          <div className="flex gap-1 pr-2 border-r border-[#444]/40">
            <button
              onClick={() => setTool("pen")}
              title="Pen (P)"
              className={`w-7 h-7 flex items-center justify-center rounded-lg transition-all ${
                tool === "pen"
                  ? "bg-[#c0c1ff]/20 text-[#c0c1ff]"
                  : "text-[#908fa0] hover:text-[#c7c4d7]"
              }`}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>edit</span>
            </button>
            <button
              onClick={() => setTool("eraser")}
              title="Eraser (E)"
              className={`w-7 h-7 flex items-center justify-center rounded-lg transition-all ${
                tool === "eraser"
                  ? "bg-[#c0c1ff]/20 text-[#c0c1ff]"
                  : "text-[#908fa0] hover:text-[#c7c4d7]"
              }`}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>ink_eraser</span>
            </button>
          </div>

          {/* Color palette */}
          <div className="flex items-center gap-1 pr-2 border-r border-[#444]/40">
            {PALETTE.map((p) => (
              <button
                key={p.value}
                onClick={() => { setColor(p.value); setTool("pen"); }}
                title={p.label}
                className={`w-4 h-4 rounded-full border-2 transition-transform hover:scale-125 ${
                  color === p.value && tool === "pen"
                    ? "border-white scale-125"
                    : "border-transparent"
                }`}
                style={{
                  backgroundColor: p.value,
                  outline: p.value === "#ffffff" || p.value === "#f8f7f4"
                    ? "1px solid rgba(255,255,255,0.25)"
                    : undefined,
                }}
              />
            ))}
          </div>

          {/* Stroke width */}
          <div className="flex items-center gap-1 pr-2 border-r border-[#444]/40">
            {WIDTH_OPTIONS.map((w) => (
              <button
                key={w.value}
                onClick={() => setStrokeWidth(w.value)}
                title={w.label}
                className={`w-7 h-7 flex items-center justify-center rounded-lg transition-all ${
                  strokeWidth === w.value ? "bg-[#c0c1ff]/20" : "hover:bg-[#2e2e2e]/60"
                }`}
              >
                <div
                  className="rounded-full"
                  style={{
                    width:  Math.max(3, Math.min(w.value * 1.2, 14)),
                    height: Math.max(3, Math.min(w.value * 1.2, 14)),
                    backgroundColor: tool === "eraser" ? "#908fa0" : color,
                  }}
                />
              </button>
            ))}
          </div>

          {/* Undo / Clear */}
          <div className="flex items-center gap-1">
            <button
              onClick={undo}
              title="Undo (Ctrl+Z)"
              className="w-7 h-7 flex items-center justify-center rounded-lg text-[#908fa0] hover:text-[#c7c4d7] transition-colors"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>undo</span>
            </button>
            <button
              onClick={clear}
              title="Clear all"
              className="w-7 h-7 flex items-center justify-center rounded-lg text-[#908fa0] hover:text-[#ff516a] transition-colors"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>delete_sweep</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
