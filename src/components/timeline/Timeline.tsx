import { useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRecording } from "../../store/useRecording";
import type { ChapterMarker } from "../../types";

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return `${String(h).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function Timeline() {
  const { chapters, elapsedMs, removeChapter, renameChapter, state } = useRecording();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const undoStackRef = useRef<ChapterMarker[][]>([]);

  const isRecording = state === "recording";
  const isPaused    = state === "paused";
  const duration    = Math.max(elapsedMs, 1);

  const startEdit = useCallback((ch: ChapterMarker) => {
    setEditingId(ch.id);
    setEditValue(ch.label);
  }, []);

  const commitEdit = useCallback(() => {
    if (!editingId) return;
    renameChapter(editingId, editValue.trim() || "Chapter");
    setEditingId(null);
  }, [editingId, editValue, renameChapter]);

  const handleDelete = useCallback((id: string) => {
    undoStackRef.current.push([...chapters]);
    removeChapter(id);
  }, [chapters, removeChapter]);

  return (
    <div className="flex flex-col h-full text-[#dae2fd]">

      {/* ── Track header row with time markers ── */}
      <div className="h-7 border-b border-[#464554]/20 flex items-center px-2 bg-[#131b2e] shrink-0">
        <span className="w-20 shrink-0 text-[9px] font-mono text-[#464554] uppercase pl-1">Tracks</span>
        <div className="flex-1 relative h-full flex items-center">
          <div className="absolute inset-0 flex items-center text-[9px] font-mono text-[#464554]/70 pointer-events-none">
            <span className="absolute" style={{ left: "0%" }}>0:00</span>
            <span className="absolute -translate-x-1/2" style={{ left: "25%" }}>{formatMs(Math.floor(duration * 0.25))}</span>
            <span className="absolute -translate-x-1/2" style={{ left: "50%" }}>{formatMs(Math.floor(duration * 0.5))}</span>
            <span className="absolute -translate-x-1/2" style={{ left: "75%" }}>{formatMs(Math.floor(duration * 0.75))}</span>
          </div>
        </div>
        {/* Status badge */}
        <div className="flex items-center gap-2 px-2 shrink-0">
          {isRecording && (
            <span className="flex items-center gap-1 text-[9px] font-mono text-[#ff516a]">
              <span className="rec-dot w-1 h-1 rounded-full bg-[#ff516a]" />
              REC
            </span>
          )}
          {isPaused && <span className="text-[9px] font-mono text-[#fbbf24]">PAUSED</span>}
          <span className="text-[9px] font-mono text-[#464554] tabular-nums">{formatMs(elapsedMs)}</span>
        </div>
      </div>

      {/* ── Tracks body ── */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Chapters track */}
        <div className="flex h-16 relative border-b border-[#464554]/15 shrink-0">
          <div className="w-20 shrink-0 flex items-center gap-1 px-2 bg-[#131b2e] border-r border-[#464554]/20">
            <span className="material-symbols-outlined text-[#908fa0]" style={{ fontSize: 14 }}>bookmark</span>
            <span className="text-[9px] font-mono text-[#908fa0]">Chapters</span>
          </div>
          <div className="flex-1 relative bg-[#060e20]/30 overflow-hidden">
            {/* Recording progress fill */}
            {state !== "idle" && (
              <div
                className={`absolute top-0 left-0 h-full pointer-events-none transition-all ${
                  isRecording ? "bg-[#ff516a]/5" : "bg-[#fbbf24]/5"
                }`}
                style={{ width: "100%" }}
              />
            )}

            {/* Playhead — always at right edge while recording */}
            {state !== "idle" && (
              <div className="absolute top-0 bottom-0 right-0 w-px bg-[#c0c1ff]/60 z-10 pointer-events-none">
                <div className="absolute top-0 -translate-x-1/2 w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[7px] border-t-[#c0c1ff]" />
              </div>
            )}

            {/* Chapter markers */}
            {chapters.map((ch) => (
              <div
                key={ch.id}
                className="absolute top-0 h-full z-10"
                style={{ left: `${(ch.timestamp / duration) * 100}%` }}
              >
                <div className="absolute top-0 bottom-0 w-px bg-[#fbbf24]/50" />
                <div
                  className="absolute top-2 bg-[#2d3449] hover:bg-[#3d4459] px-1.5 py-0.5 rounded text-[9px] font-mono text-[#fbbf24] border border-[#fbbf24]/30 -translate-x-1/2 whitespace-nowrap cursor-pointer transition-colors select-none"
                  onClick={() => startEdit(ch)}
                  title="Click to rename"
                >
                  {ch.label}
                </div>
              </div>
            ))}

            {chapters.length === 0 && (
              <div className="absolute inset-0 flex items-center pl-4">
                <span className="text-[10px] font-mono text-[#464554]">
                  Press{" "}
                  <kbd className="px-1 py-0.5 bg-[#2d3449] rounded text-[9px] font-mono text-[#908fa0]">M</kbd>
                  {" "}while recording to mark a chapter
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Chapter list — compact scrollable */}
        <div className="flex-1 overflow-y-auto">
          <AnimatePresence>
            {chapters.map((ch) => (
              <motion.div
                key={ch.id}
                layout
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 8 }}
                transition={{ duration: 0.12 }}
                className="flex items-center gap-2 px-3 py-1.5 border-b border-[#464554]/10 hover:bg-[#2d3449]/20 group transition-colors"
              >
                <div className="w-1 h-1 rounded-full bg-[#fbbf24]/70 shrink-0" />
                <span className="text-[10px] font-mono text-[#464554] tabular-nums w-14 shrink-0">
                  {formatMs(ch.timestamp)}
                </span>

                {editingId === ch.id ? (
                  <input
                    autoFocus
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onBlur={commitEdit}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitEdit();
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    className="flex-1 min-w-0 bg-transparent border-b border-[#c0c1ff]/50 text-[11px] font-mono text-[#dae2fd] outline-none pb-px"
                  />
                ) : (
                  <span
                    className="flex-1 min-w-0 text-[11px] font-mono text-[#c7c4d7] truncate cursor-pointer hover:text-[#dae2fd] transition-colors"
                    onClick={() => startEdit(ch)}
                    title="Click to rename"
                  >
                    {ch.label}
                  </span>
                )}

                <button
                  onClick={() => handleDelete(ch.id)}
                  className="opacity-0 group-hover:opacity-100 text-[#464554] hover:text-[#ff516a] transition-all focus-visible:opacity-100 p-0.5 rounded shrink-0"
                  aria-label={`Delete chapter: ${ch.label}`}
                >
                  <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="w-2.5 h-2.5">
                    <path d="M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5" />
                  </svg>
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
