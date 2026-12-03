import { useEffect, useRef, useState, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useCaptions, parseScriptSlideSections } from "../../store/useCaptions";
import { useSlidesStore } from "../../store/useSlidesStore";

interface TeleprompterProps {
  /** Full-bleed mode for the dedicated prompter window: fills its parent and ignores `teleprompter.visible`. */
  embedded?: boolean;
}

export default function Teleprompter({ embedded = false }: TeleprompterProps = {}) {
  const { teleprompter, scriptText, lastSpeechAt, targetSlideIndex, jumpSignal } = useCaptions(
    useShallow((s) => ({
      teleprompter: s.teleprompter,
      scriptText: s.scriptText,
      lastSpeechAt: s.lastSpeechAt,
      targetSlideIndex: s.targetSlideIndex,
      jumpSignal: s.jumpSignal,
    }))
  );
  const activeSlideIndex = useSlidesStore((s) => s.activeSlideIndex);
  const {
    visible: configVisible,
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
    scrollPlaying,
  } = teleprompter;
  const visible = embedded || configVisible;

  const scrollRef = useRef<HTMLDivElement>(null);
  const timerRef  = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSpeechTimeRef = useRef<number>(Date.now());
  const [containerHeight, setContainerHeight] = useState(130);
  const scrollPosRef = useRef(0);

  // Reset scroll position when scriptText or visible changes
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    scrollPosRef.current = 0;
  }, [scriptText, visible]);

  // ResizeObserver to track container height dynamically
  useEffect(() => {
    if (!scrollRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerHeight(entry.contentRect.height);
      }
    });
    observer.observe(scrollRef.current);
    return () => observer.disconnect();
  }, []);

  const lineSpacingMultiplier =
    lineSpacing === "loose"
      ? 2.0
      : lineSpacing === "double"
      ? 2.8
      : 1.5;

  const lineHeightPt = fontSize * lineSpacingMultiplier;

  // Track speech activity based on transcript additions
  useEffect(() => {
    if (lastSpeechAt > 0) {
      lastSpeechTimeRef.current = lastSpeechAt;
    }
  }, [lastSpeechAt]);

  // Auto-scroll teleprompter to active slide tag on slide change or jump signal
  useEffect(() => {
    if (!scrollRef.current) return;
    const targetIdx = targetSlideIndex ?? activeSlideIndex;
    const targetEl = scrollRef.current.querySelector<HTMLElement>(`#teleprompter-slide-target-${targetIdx}`);
    if (targetEl) {
      const containerRect = scrollRef.current.getBoundingClientRect();
      const elRect = targetEl.getBoundingClientRect();
      const offset = elRect.top - containerRect.top + scrollRef.current.scrollTop - (containerHeight / 2 - 20);
      const targetScroll = Math.max(0, offset);

      scrollRef.current.scrollTo({
        top: targetScroll,
        behavior: "smooth",
      });
      scrollPosRef.current = targetScroll;
    }
  }, [activeSlideIndex, jumpSignal, containerHeight]);

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!visible || !scrollPlaying || !scrollRef.current) return;

    timerRef.current = setInterval(() => {
      if (autoPause) {
        const elapsedSinceSpeech = (Date.now() - lastSpeechTimeRef.current) / 1000;
        const maxGapAllowed = (pauseThreshold ?? 1.2) * Math.max(0.1, 1.5 - (sensitivity ?? 7) * 0.1);
        if (elapsedSinceSpeech > maxGapAllowed) {
          return;
        }
      }

      const pxPerTick = speed * 0.4;
      scrollPosRef.current += pxPerTick;
      if (scrollRef.current) {
        scrollRef.current.scrollTop = Math.floor(scrollPosRef.current);
      }
    }, 50);

    return () => clearInterval(timerRef.current!);
  }, [visible, scrollPlaying, speed, autoPause, sensitivity, pauseThreshold]);

  const sections = useMemo(() => {
    return parseScriptSlideSections(scriptText);
  }, [scriptText]);

  const hasSlideTags = useMemo(() => {
    return /\[Slide\s*\d+/i.test(scriptText);
  }, [scriptText]);

  if (!visible) return null;

  return (
    <div
      className={
        embedded
          ? "w-full h-full bg-[#0b0b0c] flex flex-col items-center justify-center"
          : "w-full h-[125px] bg-[#121212] border-b border-[#2e2e2e]/50 flex flex-col items-center justify-center shrink-0"
      }
    >

      {/* Scroll area wrapper */}
      <div className={embedded ? "w-full h-full relative overflow-hidden" : "w-full max-w-[720px] h-[105px] relative overflow-hidden"}>
        
        {/* Reading line focus band — fixed in center of the container */}
        {centerFocusHighlight && (
          <div
            className="absolute left-0 right-0 pointer-events-none z-10 border-y transition-colors duration-300"
            style={{
              top: `${containerHeight / 2 - (lineHeightPt * 1.33) / 2}px`,
              height: `${lineHeightPt * 1.33}px`,
              backgroundColor: `${readingCueColor ?? "#6366f1"}15`,
              borderColor: `${readingCueColor ?? "#6366f1"}40`,
            }}
          />
        )}

        <div
          ref={scrollRef}
          className={`absolute inset-0 overflow-y-auto ${readingMarginGuide ? "border-x-2" : ""}`}
          style={{
            scrollbarWidth: "none",
            borderLeftColor: readingMarginGuide ? (readingCueColor ?? "#6366f1") : undefined,
            borderRightColor: readingMarginGuide ? (readingCueColor ?? "#6366f1") : undefined,
          }}
          aria-label="Teleprompter script"
        >
          {/* Hide Chrome/Safari scrollbar style injection */}
          <style>{`
            div::-webkit-scrollbar {
              display: none;
            }
          `}</style>

          <div
            className="px-8"
            style={{
              transform: mirrored ? "scaleX(-1)" : undefined,
              textAlign: alignment ?? "center",
              paddingTop: `${containerHeight / 2 - (lineHeightPt * 1.33) / 2}px`,
              paddingBottom: `${containerHeight / 2}px`,
            }}
          >
            {scriptText ? (
              hasSlideTags ? (
                <div className="flex flex-col gap-4">
                  {sections.map((sec) => {
                    const isCurrent = activeSlideIndex === sec.slideIndex;
                    return (
                      <div
                        key={`sec-${sec.slideIndex}`}
                        id={`teleprompter-slide-target-${sec.slideIndex}`}
                        className="flex flex-col items-center gap-2 transition-all duration-300"
                      >
                        <div
                          className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full font-mono text-[11px] font-bold tracking-wider transition-all duration-300 ${
                            isCurrent
                              ? "bg-cyan-500 text-slate-950 ring-4 ring-cyan-400/30 shadow-[0_0_15px_rgba(6,182,212,0.8)] scale-105"
                              : "bg-white/10 text-cyan-400 border border-cyan-400/30 opacity-75"
                          }`}
                        >
                          <span>▶ SLIDE {sec.slideIndex}</span>
                          {sec.title && <span>· {sec.title}</span>}
                        </div>
                        <p
                          className="text-[var(--t0)] whitespace-pre-wrap font-semibold leading-relaxed"
                          style={{
                            fontSize: `${fontSize}px`,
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
                            textShadow: "0 2px 4px rgba(0,0,0,0.85)",
                          }}
                        >
                          {sec.content}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p
                  className="text-[var(--t0)] whitespace-pre-wrap transition-all duration-300 font-semibold leading-relaxed"
                  style={{
                    fontSize: `${fontSize}px`,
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
                    textShadow: "0 2px 4px rgba(0,0,0,0.85)",
                  }}
                >
                  {scriptText}
                </p>
              )
            ) : (
              <p
                className="text-[var(--t2)] italic"
                style={{
                  fontSize: "13px",
                  fontFamily: "'Geist', 'Inter', system-ui, -apple-system, sans-serif",
                }}
              >
                Paste your script in the Teleprompter tab on the left...
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
