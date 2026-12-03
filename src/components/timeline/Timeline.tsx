import React, { memo, useRef, useState, useCallback, useMemo } from "react";
import Track from "../primitives/Track";
import Block from "../primitives/Block";
import Playhead from "../primitives/Playhead";
import { useRecording } from "../../store/useRecording";
import { useLayout } from "../../store/useLayout";
import { useSlidesStore } from "../../store/useSlidesStore";
import { useOverlaysStore } from "../../store/useOverlaysStore";
import { useDrawing } from "../../store/useDrawing";
import type {
  VideoSegment,
  QuizCheckpoint,
  DetectedSilence,
  SlideMarker,
  ChapterMarker,
  OverlayItem,
  LayoutBlock,
  SpatialBlock,
  Stroke,
  LayoutId,
} from "../../types";

export type TimelineMode = "recording" | "review";

export type TimelineTrackId =
  | "segments"
  | "layout"
  | "slides"
  | "chapters"
  | "overlays"
  | "strokes"
  | "audio";

export interface TimelineProps {
  mode?: TimelineMode;
  currentTimeMs: number;
  durationMs: number;
  onSeek?: (timeMs: number) => void;
  enabledTracks?: TimelineTrackId[];

  // Segments (Review mode)
  segments?: VideoSegment[];
  selectedSegmentId?: string | null;
  onSelectSegment?: (id: string | null) => void;

  // Silences
  detectedSilences?: DetectedSilence[];
  onCutSilence?: (silenceId: string) => void;

  // Quiz Checkpoints
  quizCheckpoints?: QuizCheckpoint[];
  onSelectQuizCheckpoint?: (q: QuizCheckpoint) => void;

  // Overrides for data tracks (optional, defaults to stores)
  layoutBlocks?: (LayoutBlock | SpatialBlock)[];
  slideMarkers?: SlideMarker[];
  chapters?: ChapterMarker[];
  overlays?: OverlayItem[];
  strokes?: Stroke[];
  zoomBlocks?: Array<{ id: string; startMs: number; endMs: number; label?: string }>;
  audioWaveform?: number[];

  // Action helpers
  onAddChapter?: (timeMs: number) => void;
  onAddSlideMarker?: (timeMs: number) => void;

  // UI / Layout
  collapsed?: boolean;
  onCollapse?: (v: boolean) => void;
  className?: string;
}

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatSec(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

function getLayoutName(layoutId?: LayoutId): string {
  switch (layoutId) {
    case 1:
      return "Picture-in-picture";
    case 2:
      return "Split";
    case 3:
      return "Spotlight";
    case 4:
      return "Slides";
    case 5:
      return "Whiteboard";
    case 6:
      return "Clean";
    default:
      return "Preset";
  }
}

const EMPTY_ZOOM_BLOCKS: NonNullable<TimelineProps["zoomBlocks"]> = [];

interface TimelineTracksProps {
  visibleTracks: TimelineTrackId[];
  safeDurationMs: number;
  activeSegments: VideoSegment[];
  selectedSegmentId: TimelineProps["selectedSegmentId"];
  onSelectSegment: TimelineProps["onSelectSegment"];
  layoutBlocks: (LayoutBlock | SpatialBlock)[];
  zoomBlocks: NonNullable<TimelineProps["zoomBlocks"]>;
  slideMarkers: NonNullable<TimelineProps["slideMarkers"]>;
  chapters: NonNullable<TimelineProps["chapters"]>;
  overlays: NonNullable<TimelineProps["overlays"]>;
  strokes: NonNullable<TimelineProps["strokes"]>;
  detectedSilences: NonNullable<TimelineProps["detectedSilences"]>;
  onCutSilence: TimelineProps["onCutSilence"];
  waveformBars: number[];
}

/** Track rows only: deliberately does not receive currentTimeMs so playback ticks don't re-render it. */
const TimelineTracks = memo(function TimelineTracks({
  visibleTracks,
  safeDurationMs,
  activeSegments,
  selectedSegmentId,
  onSelectSegment,
  layoutBlocks,
  zoomBlocks,
  slideMarkers,
  chapters,
  overlays,
  strokes,
  detectedSilences,
  onCutSilence,
  waveformBars,
}: TimelineTracksProps) {
  return (
    <>
        {/* 1. Segments Track (Review Mode) */}
        {visibleTracks.includes("segments") && (
          <Track label="Segments" data-testid="track-segments">
            {activeSegments.map((seg, idx) => {
              const startPct = (seg.startMs / safeDurationMs) * 100;
              const widthPct = Math.max(0.5, ((seg.endMs - seg.startMs) / safeDurationMs) * 100);
              const isSelected = seg.id === selectedSegmentId;
              const isDeleted = seg.deleted;

              return (
                <Block
                  key={seg.id}
                  kind={isDeleted ? "removed" : "kept"}
                  leftPct={startPct}
                  widthPct={widthPct}
                  selected={isSelected}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectSegment?.(isSelected ? null : seg.id);
                  }}
                  title={`Segment ${idx + 1}: ${formatTime(seg.startMs)} - ${formatTime(seg.endMs)} (${formatSec(
                    seg.endMs - seg.startMs
                  )})${isDeleted ? " [Excluded]" : " [Kept]"}`}
                >
                  <div className="flex items-center justify-between w-full overflow-hidden text-[9px] pointer-events-none gap-1">
                    <span className="truncate font-semibold">
                      {isDeleted ? "✂ Cut" : `Seg ${idx + 1}`}
                    </span>
                    {widthPct > 4 && (
                      <span className="opacity-70 tabular-nums">
                        {formatSec(seg.endMs - seg.startMs)}
                      </span>
                    )}
                  </div>
                </Block>
              );
            })}
          </Track>
        )}

        {/* 2. Spatial Layout & Zoom Track */}
        {visibleTracks.includes("layout") && (
          <Track label="Layout" data-testid="track-layout">
            {layoutBlocks.map((b) => {
              const startPct = (b.startMs / safeDurationMs) * 100;
              const widthPct = Math.max(1, ((b.endMs - b.startMs) / safeDurationMs) * 100);
              const label = getLayoutName((b as LayoutBlock).layoutId);

              return (
                <Block
                  key={b.id}
                  kind="layout"
                  leftPct={startPct}
                  widthPct={widthPct}
                  title={`Layout: ${label} (${formatTime(b.startMs)} - ${formatTime(b.endMs)})`}
                >
                  <span className="truncate font-semibold">{label}</span>
                </Block>
              );
            })}

            {zoomBlocks.map((z) => {
              const startPct = (z.startMs / safeDurationMs) * 100;
              const widthPct = Math.max(1, ((z.endMs - z.startMs) / safeDurationMs) * 100);
              return (
                <Block
                  key={z.id}
                  kind="zoom"
                  leftPct={startPct}
                  widthPct={widthPct}
                  title={`Zoom: ${z.label || "Focus Area"} (${formatTime(z.startMs)} - ${formatTime(z.endMs)})`}
                >
                  <span className="truncate">{z.label || "Zoom"}</span>
                </Block>
              );
            })}
          </Track>
        )}

        {/* 3. Slides Track */}
        {visibleTracks.includes("slides") && (
          <Track label="Slides" data-testid="track-slides">
            {slideMarkers.map((sm, idx) => {
              const startPct = (sm.timestamp / safeDurationMs) * 100;
              const widthPct = sm.endMs
                ? Math.max(1.5, ((sm.endMs - sm.timestamp) / safeDurationMs) * 100)
                : 3;

              return (
                <Block
                  key={sm.id || idx}
                  kind="slide"
                  leftPct={startPct}
                  widthPct={widthPct}
                  title={`Slide ${sm.slideIndex}: ${sm.title}`}
                >
                  <span className="truncate">
                    {sm.title ? `${sm.slideIndex}. ${sm.title}` : `Slide ${sm.slideIndex}`}
                  </span>
                </Block>
              );
            })}
          </Track>
        )}

        {/* 4. Chapters Track */}
        {visibleTracks.includes("chapters") && (
          <Track label="Chapters" data-testid="track-chapters">
            {chapters.map((ch, idx) => {
              const startPct = (ch.timestamp / safeDurationMs) * 100;
              const nextChapter = chapters[idx + 1];
              const widthPct = nextChapter
                ? Math.max(1.5, ((nextChapter.timestamp - ch.timestamp) / safeDurationMs) * 100)
                : 4;

              return (
                <Block
                  key={ch.id}
                  kind="chapter"
                  leftPct={startPct}
                  widthPct={widthPct}
                  title={`Chapter: ${ch.label} (${formatTime(ch.timestamp)})`}
                >
                  <span className="truncate">{ch.label}</span>
                </Block>
              );
            })}
          </Track>
        )}

        {/* 5. Overlays Track */}
        {visibleTracks.includes("overlays") && (
          <Track label="Overlays" data-testid="track-overlays">
            {overlays.map((ov) => {
              const startPct = (ov.startMs / safeDurationMs) * 100;
              const widthPct = Math.max(1.5, ((ov.endMs - ov.startMs) / safeDurationMs) * 100);

              return (
                <Block
                  key={ov.id}
                  kind="overlay"
                  leftPct={startPct}
                  widthPct={widthPct}
                  title={`Overlay: ${ov.name} (${formatTime(ov.startMs)} - ${formatTime(ov.endMs)})`}
                >
                  <span className="truncate">{ov.name}</span>
                </Block>
              );
            })}
          </Track>
        )}

        {/* 6. Strokes Track (Drawing Annotations) */}
        {visibleTracks.includes("strokes") && (
          <Track label="Strokes" data-testid="track-strokes">
            {strokes.map((st, idx) => {
              const startPct = (st.startMs / safeDurationMs) * 100;
              const endMs = st.endMs ?? safeDurationMs;
              const widthPct = Math.max(1, ((endMs - st.startMs) / safeDurationMs) * 100);

              return (
                <Block
                  key={st.id || idx}
                  kind="stroke"
                  leftPct={startPct}
                  widthPct={widthPct}
                  title={`Stroke ${idx + 1}: ${st.points.length} pts (${formatTime(st.startMs)})`}
                >
                  <span className="truncate">Pen {idx + 1}</span>
                </Block>
              );
            })}
          </Track>
        )}

        {/* 7. Audio & Silence Track */}
        {visibleTracks.includes("audio") && (
          <Track label="Audio" data-testid="track-audio" className="h-10">
            {/* Waveform peak bars */}
            <div className="absolute inset-0 flex items-center px-1 gap-[2px] opacity-40 pointer-events-none">
              {waveformBars.map((val, idx) => (
                <div
                  key={idx}
                  className="flex-1 bg-[var(--sel)] rounded-full min-w-[2px]"
                  style={{ height: `${Math.round(val * 85)}%` }}
                />
              ))}
            </div>

            {/* Detected silence cut overlays */}
            {detectedSilences.map((silence) => {
              const leftPct = (silence.startMs / safeDurationMs) * 100;
              const widthPct = Math.max(0.6, (silence.durationMs / safeDurationMs) * 100);

              return (
                <div
                  key={silence.id}
                  className="absolute top-0.5 bottom-0.5 z-10 rounded border border-[var(--tally-line)] bg-[var(--tally-wash)] hover:bg-[rgba(255,59,48,0.25)] cursor-pointer flex items-center justify-center transition-colors"
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCutSilence?.(silence.id);
                  }}
                  title={`Detected Silence: ${formatSec(silence.durationMs)} (${formatTime(
                    silence.startMs
                  )} - ${formatTime(silence.endMs)}). Click to cut.`}
                >
                  <span className="text-[7px] font-mono text-[var(--tally)] font-bold truncate px-0.5 pointer-events-none">
                    SILENCE
                  </span>
                </div>
              );
            })}
          </Track>
        )}

    </>
  );
});

/** Global playhead spanning all tracks — the only per-tick part of the track area. */
function PlayheadOverlay({ currentTimeMs, safeDurationMs }: { currentTimeMs: number; safeDurationMs: number }) {
  const playheadPct = Math.min(100, Math.max(0, (currentTimeMs / safeDurationMs) * 100));
  return (
    <div
      className="absolute top-0 bottom-0 pointer-events-none z-40"
      style={{ left: `calc(4rem + (100% - 4rem) * ${playheadPct / 100})` }}
    >
      <Playhead leftPct={0} />
    </div>
  );
}

export default function Timeline({
  mode = "recording",
  currentTimeMs,
  durationMs,
  onSeek,
  enabledTracks,
  segments: customSegments,
  selectedSegmentId,
  onSelectSegment,
  detectedSilences: customSilences,
  onCutSilence,
  quizCheckpoints: customQuizzes,
  onSelectQuizCheckpoint,
  layoutBlocks: customLayoutBlocks,
  slideMarkers: customSlideMarkers,
  chapters: customChapters,
  overlays: customOverlays,
  strokes: customStrokes,
  zoomBlocks = EMPTY_ZOOM_BLOCKS,
  audioWaveform,
  collapsed = false,
  onCollapse,
  className = "",
}: TimelineProps) {
  // Store fallbacks — per-field selectors so unrelated store updates don't re-render
  const storeSegments = useRecording((s) => s.activeSegments);
  const storeChapters = useRecording((s) => s.chapters);
  const storeSilences = useRecording((s) => s.detectedSilences);
  const storeQuizzes = useRecording((s) => s.quizCheckpoints);
  const storeLayoutBlocks = useLayout((s) => s.layoutBlocks);
  const storeSlideMarkers = useSlidesStore((s) => s.slideMarkers);
  const storeOverlays = useOverlaysStore((s) => s.overlays);
  const storeStrokes = useDrawing((s) => s.strokes);

  const activeSegments = customSegments ?? storeSegments;
  const layoutBlocks = customLayoutBlocks ?? storeLayoutBlocks;
  const slideMarkers = customSlideMarkers ?? storeSlideMarkers;
  const chapters = customChapters ?? storeChapters;
  const overlays = customOverlays ?? storeOverlays;
  const strokes = customStrokes ?? storeStrokes;
  const detectedSilences = customSilences ?? storeSilences;
  const quizCheckpoints = customQuizzes ?? storeQuizzes;

  // Container refs for mouse scrub calculation
  const tracksAreaRef = useRef<HTMLDivElement>(null);
  const rulerAreaRef = useRef<HTMLDivElement>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState<number | null>(null);

  // Safe duration calculation (at least 1 second)
  const safeDurationMs = Math.max(1000, durationMs);

  // Determine active track list
  const visibleTracks = useMemo<TimelineTrackId[]>(() => {
    if (enabledTracks && enabledTracks.length > 0) {
      return enabledTracks;
    }
    if (mode === "review") {
      return ["segments", "layout", "slides", "chapters", "overlays", "strokes", "audio"];
    }
    // Recording mode default
    return ["layout", "slides", "chapters", "overlays"];
  }, [mode, enabledTracks]);

  // Ruler tick marks (6 evenly spaced points)
  const rulerTicks = useMemo(() => {
    const ticks: { ms: number; pct: number }[] = [];
    const count = 5;
    for (let i = 0; i <= count; i++) {
      const pct = (i / count) * 100;
      const ms = Math.floor((pct / 100) * safeDurationMs);
      ticks.push({ ms, pct });
    }
    return ticks;
  }, [safeDurationMs]);

  // Scrub calculation
  const getScrubTimeFromClientX = useCallback(
    (clientX: number): number => {
      const targetEl = rulerAreaRef.current || tracksAreaRef.current;
      if (!targetEl) return 0;
      const rect = targetEl.getBoundingClientRect();
      const rawPct = rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
      const clampedPct = Math.max(0, Math.min(1, rawPct));
      return Math.round(clampedPct * safeDurationMs);
    },
    [safeDurationMs]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return; // primary click only
      const timeMs = getScrubTimeFromClientX(e.clientX);
      setIsScrubbing(true);
      onSeek?.(timeMs);

      const onMouseMove = (ev: MouseEvent) => {
        const moveTimeMs = getScrubTimeFromClientX(ev.clientX);
        onSeek?.(moveTimeMs);
      };

      const onMouseUp = () => {
        setIsScrubbing(false);
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };

      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [getScrubTimeFromClientX, onSeek]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!tracksAreaRef.current) return;
      const rect = tracksAreaRef.current.getBoundingClientRect();
      const rawPct = (clientX: number) => Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const pct = rawPct(e.clientX);
      setHoverPct(pct * 100);
      setHoverTime(Math.round(pct * safeDurationMs));
    },
    [safeDurationMs]
  );

  const handleMouseLeave = useCallback(() => {
    setHoverTime(null);
    setHoverPct(null);
  }, []);

  // Synthetic or real audio peaks for audio track visualization
  const waveformBars = useMemo(() => {
    if (audioWaveform && audioWaveform.length > 0) {
      return audioWaveform;
    }
    // Generate deterministic pseudo-random bars for display
    const barCount = 64;
    const bars: number[] = [];
    for (let i = 0; i < barCount; i++) {
      const x = i / barCount;
      const wave = Math.sin(x * Math.PI * 4) * 0.3 + 0.5;
      const noise = ((i * 17 + 7) % 23) / 46;
      bars.push(Math.min(1, Math.max(0.1, wave * 0.7 + noise * 0.3)));
    }
    return bars;
  }, [audioWaveform]);

  if (collapsed) {
    return (
      <div
        className={`h-7 bg-[var(--g1)] border-t border-[var(--ln)] flex items-center justify-between px-3 font-[var(--font-panel)] text-[10px] tracking-wider text-[var(--t2)] ${className}`}
      >
        <span className="font-bold">TIMELINE</span>
        <button
          type="button"
          onClick={() => onCollapse?.(false)}
          className="text-[var(--t3)] hover:text-[var(--t1)] font-mono text-[9px] uppercase px-1.5 py-0.5 rounded bg-[var(--g2)] border border-[var(--ln)]"
          title="Expand timeline"
        >
          Expand
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="unified-timeline"
      className={`relative flex flex-col bg-[var(--g1)] border-t border-[var(--ln)] select-none overflow-hidden ${
        isScrubbing ? "cursor-ew-resize" : ""
      } ${className}`}
    >
      {/* ── Time Ruler ── */}
      <div
        className="h-6 flex items-stretch border-b border-[var(--ln)] bg-[var(--g2)] shrink-0 relative cursor-pointer"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        {/* Track Label spacer */}
        <div className="w-16 shrink-0 flex items-center px-2 font-[var(--font-panel)] text-[9px] font-bold tracking-[0.09em] uppercase text-[var(--t3)] border-r border-[var(--ln)] bg-[var(--g1)]">
          {formatTime(currentTimeMs)}
        </div>

        {/* Ruler area with time ticks */}
        <div
          ref={rulerAreaRef}
          className="relative flex-1 flex items-center font-[var(--font-mono)] text-[9px] text-[var(--t3)]"
        >
          {rulerTicks.map((t, idx) => (
            <div
              key={idx}
              className="absolute top-0 bottom-0 flex items-center pointer-events-none transform -translate-x-1/2"
              style={{ left: `${t.pct}%` }}
            >
              <div className="h-1.5 w-[1px] bg-[var(--ln2)] self-end mb-0.5" />
              <span className="ml-1 tabular-nums">{formatTime(t.ms)}</span>
            </div>
          ))}

          {/* Quiz checkpoint pins on ruler */}
          {quizCheckpoints.map((q) => {
            const leftPct = (q.timestampMs / safeDurationMs) * 100;
            return (
              <button
                key={q.id}
                type="button"
                className="absolute top-0.5 bottom-0.5 z-20 flex items-center group -translate-x-1/2 cursor-pointer focus:outline-none"
                style={{ left: `${leftPct}%` }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectQuizCheckpoint?.(q);
                }}
                title={`Quiz Checkpoint: ${q.title} (${formatTime(q.timestampMs)})`}
              >
                <div className="w-3 h-3 rounded-full bg-[var(--armed)] border border-[var(--g0)] flex items-center justify-center text-[7px] font-bold text-black group-hover:scale-125 transition-transform">
                  ?
                </div>
              </button>
            );
          })}
        </div>

        {/* Collapse toggle */}
        {onCollapse && (
          <button
            type="button"
            onClick={() => onCollapse(true)}
            className="w-8 shrink-0 flex items-center justify-center text-[var(--t3)] hover:text-[var(--t1)] border-l border-[var(--ln)]"
            title="Collapse timeline"
          >
            <span className="text-[10px]">▾</span>
          </button>
        )}
      </div>

      {/* ── Multi-Track Container ── */}
      <div
        ref={tracksAreaRef}
        className="relative flex flex-col flex-1 overflow-y-auto overflow-x-hidden"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        <TimelineTracks
          visibleTracks={visibleTracks}
          safeDurationMs={safeDurationMs}
          activeSegments={activeSegments}
          selectedSegmentId={selectedSegmentId}
          onSelectSegment={onSelectSegment}
          layoutBlocks={layoutBlocks}
          zoomBlocks={zoomBlocks}
          slideMarkers={slideMarkers}
          chapters={chapters}
          overlays={overlays}
          strokes={strokes}
          detectedSilences={detectedSilences}
          onCutSilence={onCutSilence}
          waveformBars={waveformBars}
        />

        {/* ── Hover Guide Needle & Tooltip ── */}
        {hoverTime !== null && hoverPct !== null && (
          <div
            className="absolute top-0 bottom-0 w-[1px] bg-[var(--t2)] opacity-70 z-30 pointer-events-none"
            style={{ left: `calc(4rem + (100% - 4rem) * ${hoverPct / 100})` }}
          >
            <div className="absolute -top-6 -translate-x-1/2 px-1 py-0.5 rounded bg-[var(--g3)] border border-[var(--ln2)] font-[var(--font-mono)] text-[9px] text-[var(--t1)] whitespace-nowrap shadow-md">
              {formatTime(hoverTime)}
            </div>
          </div>
        )}

        <PlayheadOverlay currentTimeMs={currentTimeMs} safeDurationMs={safeDurationMs} />
      </div>
    </div>
  );
}
