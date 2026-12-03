import type { CompanionTool } from "../../types/companion";
import type { LayoutId } from "../../types";

interface CompanionToolbarProps {
  tool: CompanionTool;
  onSelectTool: (tool: CompanionTool) => void;
  color: string;
  onSelectColor: (color: string) => void;
  strokeWidth: number;
  onSelectStrokeWidth: (width: number) => void;
  canvasMode: "slide" | "blackboard" | "whiteboard" | "grid";
  onChangeCanvasMode: (mode: "slide" | "blackboard" | "whiteboard" | "grid") => void;
  slideIndex: number;
  totalSlides: number;
  onPrevSlide: () => void;
  onNextSlide: () => void;
  activeLayout: LayoutId;
  onSelectLayout: (layoutId: LayoutId) => void;
  onUndo: () => void;
  onClear: () => void;
  onToggleNotes: () => void;
  hasNotes: boolean;
  notesOpen: boolean;
}

const COLORS = [
  { name: "White", value: "#ffffff" },
  { name: "Yellow", value: "#facc15" },
  { name: "Cyan", value: "#38bdf8" },
  { name: "Coral", value: "#f87171" },
  { name: "Green", value: "#4ade80" },
];

const STROKE_SIZES = [
  { label: "Fine", value: 5 },
  { label: "Medium", value: 10 },
  { label: "Bold", value: 18 },
];

export default function CompanionToolbar({
  tool,
  onSelectTool,
  color,
  onSelectColor,
  strokeWidth,
  onSelectStrokeWidth,
  canvasMode,
  onChangeCanvasMode,
  slideIndex,
  totalSlides,
  onPrevSlide,
  onNextSlide,
  activeLayout,
  onSelectLayout,
  onUndo,
  onClear,
  onToggleNotes,
  hasNotes,
  notesOpen,
}: CompanionToolbarProps) {
  return (
    <footer className="fixed bottom-0 inset-x-0 z-40 bg-[#0b1120]/95 backdrop-blur-xl border-t border-slate-800/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-2xl select-none">
      {/* Left: Tool Selection & Colors */}
      <div className="flex items-center gap-2">
        {/* Tool buttons */}
        <div className="flex items-center bg-slate-900/90 rounded-xl p-1 border border-slate-800">
          <button
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              tool === "pen"
                ? "bg-cyan-500 text-white shadow-md shadow-cyan-500/20"
                : "text-slate-400 hover:text-white"
            }`}
            onClick={() => onSelectTool("pen")}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 19l7-7 3 3-7 7-3-3z" />
              <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
              <path d="M2 2l7.586 7.586" />
              <circle cx="11" cy="11" r="2" />
            </svg>
            <span>Pen</span>
          </button>

          <button
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              tool === "highlighter"
                ? "bg-amber-500 text-white shadow-md shadow-amber-500/20"
                : "text-slate-400 hover:text-white"
            }`}
            onClick={() => onSelectTool("highlighter")}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M9 11l-6 6v3h3l6-6" />
              <path d="M22 2l-7 7-4-4 7-7 4 4z" />
            </svg>
            <span>Highlight</span>
          </button>

          <button
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              tool === "eraser"
                ? "bg-rose-500 text-white shadow-md shadow-rose-500/20"
                : "text-slate-400 hover:text-white"
            }`}
            onClick={() => onSelectTool("eraser")}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M18 20L6 8l6-6 12 12-6 6z" />
              <path d="M2 20h20" />
            </svg>
            <span>Eraser</span>
          </button>

          <button
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
              tool === "laser"
                ? "bg-red-500 text-white shadow-md shadow-red-500/20 animate-pulse"
                : "text-slate-400 hover:text-white"
            }`}
            onClick={() => onSelectTool("laser")}
          >
            <span className="w-2 h-2 rounded-full bg-red-400" />
            <span>Laser</span>
          </button>
        </div>

        {/* Color Palette (only when tool !== 'eraser') */}
        {tool !== "eraser" && (
          <div className="flex items-center gap-1.5 bg-slate-900/90 rounded-xl px-2 py-1.5 border border-slate-800">
            {COLORS.map((c) => (
              <button
                key={c.value}
                onClick={() => onSelectColor(c.value)}
                style={{ backgroundColor: c.value }}
                className={`w-6 h-6 rounded-full transition-transform ${
                  color === c.value
                    ? "scale-110 ring-2 ring-cyan-400 ring-offset-2 ring-offset-slate-900 shadow-md"
                    : "opacity-80 hover:opacity-100"
                }`}
                title={c.name}
              />
            ))}
          </div>
        )}

        {/* Stroke Sizes */}
        {tool !== "eraser" && tool !== "laser" && (
          <div className="flex items-center bg-slate-900/90 rounded-xl p-1 border border-slate-800">
            {STROKE_SIZES.map((s) => (
              <button
                key={s.value}
                onClick={() => onSelectStrokeWidth(s.value)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  strokeWidth === s.value
                    ? "bg-slate-700 text-cyan-300"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        {/* Undo & Clear */}
        <div className="flex items-center gap-1">
          <button
            onClick={onUndo}
            className="p-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
            title="Undo Last Stroke"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M3 7v6h6" />
              <path d="M21 17a9 9 0 00-9-9 9 9 0 00-6 2.3L3 13" />
            </svg>
          </button>
          <button
            onClick={onClear}
            className="p-2 rounded-xl bg-slate-900/90 hover:bg-rose-950/40 text-rose-400 border border-slate-800 hover:border-rose-800/40 transition-colors"
            title="Clear All Drawings"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
            </svg>
          </button>
        </div>
      </div>

      {/* Center: Canvas View Mode Pill */}
      <div className="flex items-center bg-slate-900/90 rounded-xl p-1 border border-slate-800">
        <button
          onClick={() => onChangeCanvasMode("slide")}
          className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
            canvasMode === "slide"
              ? "bg-cyan-600 text-white font-semibold"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Annotate Slide
        </button>
        <button
          onClick={() => onChangeCanvasMode("blackboard")}
          className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
            canvasMode === "blackboard"
              ? "bg-slate-800 text-white font-semibold"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Blackboard
        </button>
        <button
          onClick={() => onChangeCanvasMode("grid")}
          className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
            canvasMode === "grid"
              ? "bg-slate-800 text-white font-semibold"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Math Grid
        </button>
      </div>

      {/* Right: Slide Controls & ATEM Layout Switcher */}
      <div className="flex items-center gap-2">
        {/* Slide Navigation */}
        <div className="flex items-center gap-1 bg-slate-900/90 rounded-xl px-2 py-1 border border-slate-800 text-xs">
          <button
            onClick={onPrevSlide}
            disabled={slideIndex <= 1}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-800 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <span className="px-2 font-mono font-bold text-cyan-400 text-xs whitespace-nowrap">
            {slideIndex} / {Math.max(slideIndex, totalSlides)}
          </span>
          <button
            onClick={onNextSlide}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors active:scale-95"
            title="Next Slide"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>

        {/* 4 Quick Layout Switchers */}
        <div className="flex items-center gap-1 bg-slate-900/90 rounded-xl p-1 border border-slate-800">
          <button
            onClick={() => onSelectLayout(1)}
            className={`px-2 py-1 rounded-lg text-xs font-bold font-mono transition-colors ${
              activeLayout === 1 ? "bg-cyan-500 text-white" : "text-slate-400 hover:text-white"
            }`}
            title="Key 1: Slides + PiP"
          >
            K1
          </button>
          <button
            onClick={() => onSelectLayout(3)}
            className={`px-2 py-1 rounded-lg text-xs font-bold font-mono transition-colors ${
              activeLayout === 3 ? "bg-cyan-500 text-white" : "text-slate-400 hover:text-white"
            }`}
            title="Key 2: Speaker Focus"
          >
            K2
          </button>
          <button
            onClick={() => onSelectLayout(2)}
            className={`px-2 py-1 rounded-lg text-xs font-bold font-mono transition-colors ${
              activeLayout === 2 ? "bg-cyan-500 text-white" : "text-slate-400 hover:text-white"
            }`}
            title="Key 3: Code Walkthrough"
          >
            K3
          </button>
          <button
            onClick={() => onSelectLayout(6)}
            className={`px-2 py-1 rounded-lg text-xs font-bold font-mono transition-colors ${
              activeLayout === 6 ? "bg-cyan-500 text-white" : "text-slate-400 hover:text-white"
            }`}
            title="Key 4: Chalkboard"
          >
            K4
          </button>
        </div>

        {/* Notes Toggle Button */}
        {hasNotes && (
          <button
            onClick={onToggleNotes}
            className={`p-2 rounded-xl border transition-colors flex items-center gap-1 text-xs font-medium ${
              notesOpen
                ? "bg-amber-500 text-white border-amber-400"
                : "bg-slate-900/90 text-amber-300 border-slate-800 hover:border-amber-500/40"
            }`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
              <polyline points="10 9 9 9 8 9" />
            </svg>
            <span>Notes</span>
          </button>
        )}
      </div>
    </footer>
  );
}
