import { useEffect, useRef } from "react";
import { useCaptions } from "../../store/useCaptions";

export default function Teleprompter() {
  const { teleprompter, scriptText, setTeleprompter, lines } = useCaptions();
  const {
    visible,
    speed,
    fontSize,
    mirrored,
    fontFamily,
    lineSpacing,
    alignment,
    centerFocusHighlight,
    readingMarginGuide,
    readingCueColor,
    autoPause,
    sensitivity,
    pauseThreshold,
  } = teleprompter;
  const scrollRef = useRef<HTMLDivElement>(null);
  const timerRef  = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSpeechTimeRef = useRef<number>(Date.now());

  // Track speech activity based on transcript additions
  useEffect(() => {
    if (lines.length > 0) {
      lastSpeechTimeRef.current = Date.now();
    }
  }, [lines]);

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!visible || !scrollRef.current) return;

    timerRef.current = setInterval(() => {
      if (autoPause) {
        const elapsedSinceSpeech = (Date.now() - lastSpeechTimeRef.current) / 1000;
        // Higher sensitivity = smaller allowed gap. Default 7 -> max gap factor: 1.5 - 0.7 = 0.8
        const maxGapAllowed = (pauseThreshold ?? 1.2) * Math.max(0.1, 1.5 - (sensitivity ?? 7) * 0.1);
        if (elapsedSinceSpeech > maxGapAllowed) {
          // Silence gap detected, temporarily hold scrolling
          return;
        }
      }

      const pxPerTick = speed * 0.4;
      scrollRef.current?.scrollBy({ top: pxPerTick });
    }, 50);

    return () => clearInterval(timerRef.current!);
  }, [visible, speed, autoPause, sensitivity, pauseThreshold]);

  return (
    <div className="flex flex-col h-full bg-[#0b1326]">

      {/* Header */}
      <div className="h-14 border-b border-[#464554]/30 flex items-center justify-between px-4 bg-[#131b2e] shrink-0">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[#c0c1ff]" style={{ fontSize: 20 }}>description</span>
          <h3 className="text-sm font-semibold text-[#dae2fd]">Teleprompter</h3>
        </div>
        <button
          className="w-8 h-8 flex items-center justify-center rounded text-[#908fa0] hover:bg-[#2d3449]/50 hover:text-[#dae2fd] transition-colors"
          aria-label="Teleprompter options"
        >
          <span className="material-symbols-outlined" style={{ fontSize: 20 }}>more_vert</span>
        </button>
      </div>

      {/* Controls */}
      <div className="px-4 py-3 border-b border-[#464554]/20 bg-[#060e20] flex flex-col gap-3 shrink-0">
        {/* Speed */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-[10px] font-mono text-[#908fa0] uppercase tracking-wider shrink-0">Speed</span>
          <input
            type="range" min={1} max={10} value={speed}
            onChange={(e) => setTeleprompter({ speed: Number(e.target.value) })}
            className="flex-1 accent-[#c0c1ff] h-1"
          />
          <span className="text-[10px] font-mono text-[#908fa0] w-4 text-right shrink-0">{speed}</span>
        </div>

        {/* Font size */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-[10px] font-mono text-[#908fa0] uppercase tracking-wider shrink-0">Size</span>
          <input
            type="range" min={14} max={48} value={fontSize}
            onChange={(e) => setTeleprompter({ fontSize: Number(e.target.value) })}
            className="flex-1 accent-[#c0c1ff] h-1"
          />
          <span className="text-[10px] font-mono text-[#908fa0] w-6 text-right shrink-0">{fontSize}pt</span>
        </div>

        {/* Mirror + Auto-scroll buttons */}
        <div className="flex gap-2">
          <button
            onClick={() => setTeleprompter({ mirrored: !mirrored })}
            className={`flex-1 py-1.5 rounded-lg border text-[11px] font-mono flex items-center justify-center gap-1.5 transition-all ${
              mirrored
                ? "bg-[#c0c1ff]/10 border-[#c0c1ff]/30 text-[#c0c1ff]"
                : "bg-[#171f33] border-[#464554]/30 text-[#908fa0] hover:text-[#dae2fd] hover:border-[#908fa0]/30"
            }`}
            aria-pressed={mirrored}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>flip</span>
            Mirror
          </button>
          <button
            onClick={() => setTeleprompter({ visible: !visible })}
            className={`flex-1 py-1.5 rounded-lg border text-[11px] font-mono flex items-center justify-center gap-1.5 transition-all ${
              visible
                ? "bg-[#c0c1ff]/20 border-[#c0c1ff]/50 text-[#c0c1ff]"
                : "bg-[#171f33] border-[#464554]/30 text-[#908fa0] hover:text-[#dae2fd] hover:border-[#908fa0]/30"
            }`}
            aria-pressed={visible}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>record_voice_over</span>
            {visible ? "Scrolling" : "Scroll Off"}
          </button>
        </div>
      </div>

      {/* Script scroll area */}
      <div
        ref={scrollRef}
        className={`flex-1 overflow-y-auto relative bg-[#0a0f1c] ${
          readingMarginGuide ? "border-x-2" : ""
        }`}
        style={{
          boxShadow: "inset 0 20px 20px -20px rgba(0,0,0,0.8), inset 0 -20px 20px -20px rgba(0,0,0,0.8)",
          borderLeftColor: readingMarginGuide ? (readingCueColor ?? "#6366f1") : undefined,
          borderRightColor: readingMarginGuide ? (readingCueColor ?? "#6366f1") : undefined,
        }}
        aria-label="Teleprompter script"
      >
        {/* Reading line focus band */}
        {centerFocusHighlight && (
          <div
            className="absolute top-1/3 left-0 right-0 h-10 pointer-events-none z-10 border-y transition-colors duration-300"
            style={{
              backgroundColor: `${readingCueColor ?? "#6366f1"}12`,
              borderColor: `${readingCueColor ?? "#6366f1"}40`,
            }}
          />
        )}

        <div
          className="px-6 pb-24 pt-24"
          style={{
            transform: mirrored ? "scaleX(-1)" : undefined,
            textAlign: alignment ?? "center",
          }}
        >
          {scriptText ? (
            <p
              className="text-[#c7c4d7] whitespace-pre-wrap transition-all duration-300"
              style={{
                fontSize: `${fontSize}pt`,
                fontFamily:
                  fontFamily === "serif"
                    ? "Georgia, Cambria, 'Times New Roman', serif"
                    : fontFamily === "mono"
                    ? "Menlo, Monaco, Consolas, 'Courier New', monospace"
                    : "'Geist', 'Inter', system-ui, -apple-system, sans-serif",
                lineHeight:
                  lineSpacing === "loose"
                    ? "2"
                    : lineSpacing === "double"
                    ? "2.8"
                    : "1.5",
              }}
            >
              {scriptText}
            </p>
          ) : (
            <p
              className="text-[#464554] italic"
              style={{
                fontSize: Math.min(fontSize, 16) + "pt",
                fontFamily: "'Geist', 'Inter', system-ui, -apple-system, sans-serif",
              }}
            >
              Paste your script in the Teleprompter tab…
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
