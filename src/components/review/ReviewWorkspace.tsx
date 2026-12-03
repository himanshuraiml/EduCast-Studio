import { convertFileSrc } from "@tauri-apps/api/core";
import { useShallow } from "zustand/react/shallow";
import { useRef, useState, useEffect, useCallback, useMemo } from "react";
import { useRecording } from "../../store/useRecording";
import { useLayout, deriveZoomBlocks } from "../../store/useLayout";
import { useBranding } from "../../store/useBranding";
import { willStreamCopy } from "../../utils/exportEligibility";
import { detectSilencesFromSource, getCachedWindowDb, dbToWaveform } from "../../services/silenceDetector";
import ExportModal from "../export/ExportModal";
import QuizModal from "./QuizModal";
import Timeline, { type TimelineTrackId } from "../timeline/Timeline";
import {
  Deck,
  FrameRail,
  SidePanel,
  SegmentedControl,
  Card,
  Key,
  Tag,
} from "../primitives";
import type { QuizCheckpoint, LayoutId } from "../../types";

function fmt(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "00:00:00";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return `${String(h).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function fmtSec(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0.0s";
  return `${(ms / 1000).toFixed(1)}s`;
}

const MODE_OPTIONS = [
  { value: "quick", label: "Quick" },
  { value: "refine", label: "Refine" },
];

const LAYOUT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "1", label: "PiP" },
  { value: "2", label: "Split" },
  { value: "3", label: "Spotlight" },
  { value: "4", label: "Slides" },
  { value: "5", label: "Whiteboard" },
];

export default function ReviewWorkspace() {
  const {
    recordingBlob,
    programPath,
    recordingDuration,
    activeSegments,
    chapters,
    quizCheckpoints,
    detectedSilences,
    setDetectedSilences,
    setState,
    setElapsed,
    setSessionId,
    setRecordingBlob,
    initSegments,
    splitSegmentAt,
    toggleSegmentDeleted,
    trimStartAt,
    trimEndAt,
    addChapter,
    addQuizCheckpoint,
    updateQuizCheckpoint,
    removeQuizCheckpoint,
    applySilenceCuts,
    setProgramPath,
  } = useRecording(
    useShallow((s) => ({
      recordingBlob: s.recordingBlob,
      programPath: s.programPath,
      recordingDuration: s.recordingDuration,
      activeSegments: s.activeSegments,
      chapters: s.chapters,
      quizCheckpoints: s.quizCheckpoints,
      detectedSilences: s.detectedSilences,
      setDetectedSilences: s.setDetectedSilences,
      setState: s.setState,
      setElapsed: s.setElapsed,
      setSessionId: s.setSessionId,
      setRecordingBlob: s.setRecordingBlob,
      initSegments: s.initSegments,
      splitSegmentAt: s.splitSegmentAt,
      toggleSegmentDeleted: s.toggleSegmentDeleted,
      trimStartAt: s.trimStartAt,
      trimEndAt: s.trimEndAt,
      addChapter: s.addChapter,
      addQuizCheckpoint: s.addQuizCheckpoint,
      updateQuizCheckpoint: s.updateQuizCheckpoint,
      removeQuizCheckpoint: s.removeQuizCheckpoint,
      applySilenceCuts: s.applySilenceCuts,
      setProgramPath: s.setProgramPath,
    }))
  );

  const { activeLayout, setLayout, spatialBlocks } = useLayout(
    useShallow((s) => ({ activeLayout: s.activeLayout, setLayout: s.setLayout, spatialBlocks: s.spatialBlocks }))
  );
  const reviewZoomBlocks = useMemo(() => deriveZoomBlocks(spatialBlocks), [spatialBlocks]);
  const branding = useBranding((s) => s.branding);

  const videoRef = useRef<HTMLVideoElement>(null);

  // Review mode: "quick" vs "refine"
  const [reviewMode, setReviewMode] = useState<"quick" | "refine">("quick");

  // Mirrors export.rs's `will_stream_copy` (see src/utils/exportEligibility.ts):
  // Refine mode defaults normalize_audio on, same as ExportModal does, and a
  // configured watermark forces re-encode either way.
  const streamCopyEligible = willStreamCopy({
    exportMode: reviewMode,
    normalizeAudio: reviewMode === "refine",
    watermarkPath: branding.watermarkPath ?? null,
  });

  const [videoDuration, setVideoDuration] = useState(recordingDuration || 0);
  const [currentTime, setCurrentTimeState] = useState(0);
  // Latest playhead time for handlers that must not re-create on every tick.
  const currentTimeRef = useRef(0);
  const setCurrentTime = useCallback((t: number) => {
    currentTimeRef.current = t;
    setCurrentTimeState(t);
  }, []);
  // Authoritative playhead for actions: the video element, not the rAF-throttled state.
  const getPlayheadMs = useCallback(
    () => (videoRef.current ? videoRef.current.currentTime * 1000 : currentTimeRef.current),
    []
  );
  const timeRafRef = useRef<number | null>(null);
  const pendingTimeRef = useRef(0);
  useEffect(() => () => {
    if (timeRafRef.current != null) cancelAnimationFrame(timeRafRef.current);
  }, []);
  const [playing, setPlaying] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  // Refine mode states
  const [selectedSource, setSelectedSource] = useState<"screen" | "camera">("screen");
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
  const [cameraPos, setCameraPos] = useState<"lower-left" | "lower-right" | "upper-left" | "upper-right">("lower-left");
  const [easeMs] = useState<number>(300);
  const [micGainDb, setMicGainDb] = useState<number>(2.0);
  const [systemGainDb, setSystemGainDb] = useState<number>(-6.0);
  const [normaliseLufs, setNormaliseLufs] = useState<boolean>(true);

  // Smart trim sensitivity & scanning state
  const [trimSensitivity, setTrimSensitivity] = useState<"light" | "balanced" | "hard">("balanced");
  const [isScanningSilences, setIsScanningSilences] = useState(false);
  const [silenceStepIndex, setSilenceStepIndex] = useState(0);
  const lastScannedKeyRef = useRef<string>("");

  // Auto-scan audio silences whenever recordingBlob is available or sensitivity changes
  useEffect(() => {
    const scanSource: Blob | string | null =
      recordingBlob ?? (programPath ? convertFileSrc(programPath) : null);
    if (!scanSource) return;

    const scanKey =
      typeof scanSource === "string"
        ? `${trimSensitivity}_${scanSource}`
        : `${trimSensitivity}_${scanSource.size}_${scanSource.type}`;
    if (lastScannedKeyRef.current === scanKey) {
      return;
    }

    // If silences were pre-populated (e.g. from session or tests) and sensitivity hasn't changed
    if (detectedSilences.length > 0 && !lastScannedKeyRef.current) {
      lastScannedKeyRef.current = scanKey;
      return;
    }

    lastScannedKeyRef.current = scanKey;
    let active = true;

    setIsScanningSilences(true);

    let thresholdDb = -38;
    let minDurationMs = 1000;
    let paddingMs = 80;

    if (trimSensitivity === "light") {
      thresholdDb = -42;
      minDurationMs = 1500;
      paddingMs = 100;
    } else if (trimSensitivity === "hard") {
      thresholdDb = -34;
      minDurationMs = 600;
      paddingMs = 60;
    }

    // Decode result is cached per source, so a sensitivity change only re-runs findSilences.
    detectSilencesFromSource(scanSource, {
      thresholdDb,
      minDurationMs,
      paddingMs,
    }, programPath ?? undefined)
      .then((silences) => {
        if (active) {
          setDetectedSilences(silences);
          setSilenceStepIndex(0);
        }
      })
      .catch((err) => {
        console.warn("[ReviewWorkspace] detectSilencesFromSource failed:", err);
      })
      .finally(() => {
        if (active) {
          setIsScanningSilences(false);
        }
      });

    return () => {
      active = false;
    };
  }, [recordingBlob, programPath, trimSensitivity, setDetectedSilences]);

  // Timeline waveform from the same cached dB array the silence scan uses
  // (one analyze_audio call per recording).
  const [audioWaveform, setAudioWaveform] = useState<number[] | undefined>(undefined);
  useEffect(() => {
    const src: Blob | string | null =
      recordingBlob ?? (programPath ? convertFileSrc(programPath) : null);
    if (!src) {
      setAudioWaveform(undefined);
      return;
    }
    let active = true;
    getCachedWindowDb(src, 50, programPath ?? undefined)
      .then((db) => {
        if (active) setAudioWaveform(dbToWaveform(db));
      })
      .catch(() => {
        if (active) setAudioWaveform(undefined);
      });
    return () => {
      active = false;
    };
  }, [recordingBlob, programPath]);

  // Quiz Checkpoints state
  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [editingQuizCheckpoint, setEditingQuizCheckpoint] = useState<QuizCheckpoint | null>(null);
  const [activeQuizPreview, setActiveQuizPreview] = useState<QuizCheckpoint | null>(null);
  const [quizPreviewSelectedOption, setQuizPreviewSelectedOption] = useState<string | null>(null);
  const [quizPreviewSubmitted, setQuizPreviewSubmitted] = useState(false);
  const triggeredQuizzesRef = useRef<Set<string>>(new Set());

  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  // Sync initial recording duration from store
  useEffect(() => {
    if (recordingDuration > 0 && videoDuration === 0) {
      setVideoDuration(recordingDuration);
      if (activeSegments.length === 0) {
        initSegments(recordingDuration);
      }
    }
  }, [recordingDuration, videoDuration, activeSegments.length, initSegments]);

  // Create blob URL from recording blob
  useEffect(() => {
    if (!recordingBlob) return;
    const url = URL.createObjectURL(recordingBlob);
    blobUrlRef.current = url;
    setBlobUrl(url);
    setVideoError(null);
    return () => {
      URL.revokeObjectURL(url);
      blobUrlRef.current = null;
      setBlobUrl(null);
    };
  }, [recordingBlob]);

  // Tauri: stream the program file straight through the asset protocol (range
  // requests) instead of loading the whole MP4 into a Blob. Blob URL is the
  // browser-preview fallback. The <video> reloads itself when src changes.
  const fileUrl = useMemo(() => (programPath ? convertFileSrc(programPath) : null), [programPath]);
  const videoSrc = fileUrl ?? blobUrl;
  useEffect(() => {
    if (fileUrl) setVideoError(null);
  }, [fileUrl]);

  const handleDurationKnown = useCallback(
    (durSec: number) => {
      if (!Number.isFinite(durSec) || durSec <= 0) return;
      const durMs = Math.round(durSec * 1000);
      setVideoDuration((prev) => (prev > 0 ? prev : durMs));
      if (activeSegments.length === 0) {
        initSegments(durMs);
      }
    },
    [activeSegments.length, initSegments]
  );

  const handleMetadata = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setVideoError(null);

    if (Number.isFinite(video.duration) && video.duration > 0 && video.duration !== Infinity) {
      handleDurationKnown(video.duration);
    } else if (recordingDuration > 0) {
      handleDurationKnown(recordingDuration / 1000);
    }
  }, [handleDurationKnown, recordingDuration]);

  // Time update: skip deleted segments smoothly & check quiz checkpoints
  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const t = video.currentTime * 1000;
    // Publish to React at most once per animation frame.
    pendingTimeRef.current = t;
    if (timeRafRef.current == null) {
      timeRafRef.current = requestAnimationFrame(() => {
        timeRafRef.current = null;
        setCurrentTime(pendingTimeRef.current);
      });
    }

    if (!video.paused && !activeQuizPreview) {
      const hitQuiz = quizCheckpoints.find(
        (q) =>
          !triggeredQuizzesRef.current.has(q.id) &&
          t >= q.timestampMs &&
          t < q.timestampMs + 450
      );
      if (hitQuiz) {
        triggeredQuizzesRef.current.add(hitQuiz.id);
        video.pause();
        setPlaying(false);
        setActiveQuizPreview(hitQuiz);
        setQuizPreviewSelectedOption(null);
        setQuizPreviewSubmitted(false);
        return;
      }
    }

    // Skip deleted segment smoothly
    const deletedSeg = activeSegments.find(
      (seg) => seg.deleted && seg.startMs <= t && seg.endMs > t
    );
    if (deletedSeg) {
      const nextActive = activeSegments.find(
        (seg) => !seg.deleted && seg.startMs >= deletedSeg.endMs
      );
      if (nextActive) {
        video.currentTime = nextActive.startMs / 1000;
        setCurrentTime(nextActive.startMs);
      } else {
        video.pause();
        setPlaying(false);
      }
    }
  }, [activeSegments, quizCheckpoints, activeQuizPreview, setCurrentTime]);

  const seekTo = useCallback(
    (targetMs: number) => {
      const video = videoRef.current;
      const clampedMs = Math.max(0, Math.min(targetMs, videoDuration));
      if (video) {
        try {
          video.currentTime = clampedMs / 1000;
        } catch {
          // ignore seek errors
        }
      }
      setCurrentTime(clampedMs);
    },
    [videoDuration, setCurrentTime]
  );

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      if (getPlayheadMs() >= videoDuration - 100 && videoDuration > 0) {
        const firstActive = activeSegments.find((s) => !s.deleted);
        if (firstActive) {
          video.currentTime = firstActive.startMs / 1000;
          setCurrentTime(firstActive.startMs);
        }
      }

      const inDeleted = activeSegments.find(
        (s) => s.deleted && s.startMs <= getPlayheadMs() && s.endMs > getPlayheadMs()
      );
      if (inDeleted) {
        const nextActive = activeSegments.find(
          (s) => !s.deleted && s.startMs >= inDeleted.endMs
        );
        if (nextActive) {
          video.currentTime = nextActive.startMs / 1000;
          setCurrentTime(nextActive.startMs);
        }
      }

      video
        .play()
        .then(() => setPlaying(true))
        .catch((err) => {
          console.warn("Playback failed:", err);
          setPlaying(false);
        });
    } else {
      video.pause();
      setPlaying(false);
    }
  }, [activeSegments, videoDuration, setCurrentTime, getPlayheadMs]);

  // Actions
  const handleSplit = useCallback(() => {
    splitSegmentAt(getPlayheadMs());
  }, [splitSegmentAt, getPlayheadMs]);

  const handleToggleExclude = useCallback(() => {
    if (selectedSegmentId) {
      toggleSegmentDeleted(selectedSegmentId);
    } else {
      const segUnderPlayhead = activeSegments.find(
        (s) => s.startMs <= getPlayheadMs() && s.endMs > getPlayheadMs()
      );
      if (segUnderPlayhead) {
        toggleSegmentDeleted(segUnderPlayhead.id);
      }
    }
  }, [selectedSegmentId, activeSegments, toggleSegmentDeleted, getPlayheadMs]);

  const handleTrimStart = useCallback(() => {
    trimStartAt(getPlayheadMs());
  }, [trimStartAt, getPlayheadMs]);

  const handleTrimEnd = useCallback(() => {
    trimEndAt(getPlayheadMs());
  }, [trimEndAt, getPlayheadMs]);

  const handleCutSilence = useCallback((id: string) => applySilenceCuts([id]), [applySilenceCuts]);
  const handleSelectQuizCheckpoint = useCallback((q: QuizCheckpoint) => {
    setEditingQuizCheckpoint(q);
    setQuizModalOpen(true);
  }, []);
  const enabledTracks = useMemo<TimelineTrackId[]>(
    () =>
      reviewMode === "quick"
        ? ["segments", "audio"]
        : ["segments", "layout", "slides", "chapters", "strokes", "audio"],
    [reviewMode]
  );

  const handleDiscard = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
    }
    setRecordingBlob(null);
    setProgramPath(null);
    setSessionId(null);
    setElapsed(0);
    setState("idle");
  }, [setRecordingBlob, setProgramPath, setState, setElapsed, setSessionId]);

  // Durations calculation
  const totalActiveMs = useMemo(() => {
    return activeSegments
      .filter((s) => !s.deleted)
      .reduce((acc, s) => acc + (s.endMs - s.startMs), 0);
  }, [activeSegments]);

  const selectedSegment = activeSegments.find((s) => s.id === selectedSegmentId);
  const pausedTimeMs = detectedSilences.reduce((acc, d) => acc + d.durationMs, 0);

  return (
    <div className="flex flex-col h-screen w-screen bg-[var(--g0)] text-[var(--t0)] select-none overflow-hidden font-[var(--font-ui)]">
      {/* ═══════════ DECK ═══════════ */}
      <Deck>
        {/* Session Slug */}
        <span className="font-[var(--font-mono)] font-bold text-[11px] px-2 py-0.5 rounded bg-[var(--g2)] border border-[var(--ln)] text-[var(--t1)]">
          LEC-01
        </span>

        {/* Mode Switcher */}
        <SegmentedControl
          ariaLabel="Review Mode"
          options={MODE_OPTIONS}
          value={reviewMode}
          onChange={(val) => setReviewMode(val as "quick" | "refine")}
        />

        {/* Refine Layout Switcher */}
        {reviewMode === "refine" && (
          <SegmentedControl
            ariaLabel="Refine Layout"
            options={LAYOUT_OPTIONS}
            value={String(activeLayout)}
            onChange={(val) => setLayout(Number(val) as LayoutId)}
          />
        )}

        <div className="flex-1" />

        {/* Duration Delta Readout */}
        <span className="font-[var(--font-mono)] text-[10px] text-[var(--t2)] mr-2 tabular-nums">
          {fmt(videoDuration).slice(3)} → {fmt(totalActiveMs).slice(3)}
        </span>

        {/* Actions */}
        <Key
          variant="default"
          onClick={() => setShowDiscardConfirm(true)}
          title="Discard recording session"
        >
          Discard
        </Key>

        <Key
          variant="primary"
          onClick={() => setExportOpen(true)}
          title="Export lecture"
        >
          Export
        </Key>
      </Deck>

      {/* ═══════════ RIG (Stage + SidePanel) ═══════════ */}
      <div className="flex-1 flex min-h-0 relative">
        {/* ── Center Video Stage Area ── */}
        <div className="flex-1 flex flex-col min-w-0 bg-[var(--g0)] relative border-r border-[var(--ln)]">
          <div className="flex-1 relative flex items-center justify-center bg-black overflow-hidden">
            {videoSrc ? (
              <video
                ref={videoRef}
                src={videoSrc}
                playsInline
                preload="auto"
                onLoadedMetadata={handleMetadata}
                onDurationChange={handleMetadata}
                onTimeUpdate={handleTimeUpdate}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onError={() => setVideoError("Error loading video playback")}
                className="max-h-full max-w-full object-contain cursor-pointer"
                onClick={togglePlay}
              />
            ) : (
              <div className="text-[var(--t3)] text-[11px] font-mono">
                {videoError || "No video source loaded"}
              </div>
            )}

            {/* Refine mode spatial zoom/crop boundary overlay */}
            {reviewMode === "refine" && zoomLevel > 1.0 && (
              <div
                className="absolute border-2 border-[var(--armed)] rounded pointer-events-none flex flex-col justify-between p-1.5"
                style={{
                  inset: `${Math.round(20 / zoomLevel)}%`,
                  boxShadow: "0 0 0 9999px rgba(0,0,0,0.45)",
                }}
              >
                <span className="self-start px-1 rounded bg-[var(--armed-wash)] border border-[var(--armed-line)] font-[var(--font-mono)] text-[9px] text-[var(--armed)] font-bold">
                  screen · {zoomLevel.toFixed(1)}× · {fmt(currentTime)}
                </span>
                <span className="self-end px-1 rounded bg-[var(--g3)] border border-[var(--ln2)] font-[var(--font-mono)] text-[8px] text-[var(--t2)]">
                  Ease: {easeMs}ms
                </span>
              </div>
            )}

            {/* Refine mode camera position indicator */}
            {reviewMode === "refine" && activeLayout === 1 && (
              <div
                className={`absolute w-32 h-20 rounded border border-[var(--sel-l)] bg-[var(--g2)]/80 flex items-center justify-center font-[var(--font-mono)] text-[9px] text-[var(--sel)] m-4 shadow-lg pointer-events-none ${
                  cameraPos === "lower-left"
                    ? "bottom-0 left-0"
                    : cameraPos === "lower-right"
                    ? "bottom-0 right-0"
                    : cameraPos === "upper-left"
                    ? "top-0 left-0"
                    : "top-0 right-0"
                }`}
              >
                Camera (17%)
              </div>
            )}

            {/* Quiz Checkpoint In-Video Interactive Preview */}
            {activeQuizPreview && (
              <div className="absolute inset-0 z-30 bg-black/85 flex items-center justify-center p-4 backdrop-blur-sm">
                <div className="w-full max-w-md bg-[var(--g1)] border border-[var(--ln2)] rounded p-4 shadow-2xl flex flex-col gap-3">
                  <div className="flex items-center justify-between border-b border-[var(--ln)] pb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--sel-w)] border border-[var(--sel-l)] text-[var(--sel)] font-bold">
                        QUIZ CHECKPOINT
                      </span>
                      <span className="text-xs font-semibold text-[var(--t0)]">
                        {activeQuizPreview.title}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveQuizPreview(null);
                        setQuizPreviewSelectedOption(null);
                        setQuizPreviewSubmitted(false);
                      }}
                      className="text-xs text-[var(--t3)] hover:text-[var(--t0)]"
                    >
                      ✕
                    </button>
                  </div>

                  <p className="text-sm text-[var(--t0)] font-medium">
                    {activeQuizPreview.question}
                  </p>

                  <div className="flex flex-col gap-1.5">
                    {activeQuizPreview.options.map((opt) => {
                      const isSelected = quizPreviewSelectedOption === opt.id;
                      let optionBorder = "border-[var(--ln)] hover:border-[var(--ln2)]";
                      let optionBg = "bg-[var(--g2)]";

                      if (quizPreviewSubmitted) {
                        if (opt.isCorrect) {
                          optionBorder = "border-[var(--good)]";
                          optionBg = "bg-[var(--good-wash)]";
                        } else if (isSelected && !opt.isCorrect) {
                          optionBorder = "border-[var(--bad)]";
                          optionBg = "bg-[var(--bad-wash)]";
                        }
                      } else if (isSelected) {
                        optionBorder = "border-[var(--sel)]";
                        optionBg = "bg-[var(--sel-w)]";
                      }

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={quizPreviewSubmitted}
                          onClick={() => setQuizPreviewSelectedOption(opt.id)}
                          className={`flex items-center gap-2 p-2 rounded border text-left text-xs transition-colors ${optionBorder} ${optionBg}`}
                        >
                          <span className="w-4 h-4 rounded-full border border-current flex items-center justify-center text-[9px] shrink-0">
                            {isSelected ? "●" : ""}
                          </span>
                          <span className="flex-1 text-[var(--t0)]">{opt.text}</span>
                        </button>
                      );
                    })}
                  </div>

                  {quizPreviewSubmitted && activeQuizPreview.explanation && (
                    <div className="p-2 rounded bg-[var(--g2)] border border-[var(--ln)] text-[11px] text-[var(--t1)]">
                      <span className="font-semibold text-[var(--t0)]">Explanation: </span>
                      {activeQuizPreview.explanation}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ln)]">
                    {!quizPreviewSubmitted ? (
                      <Key
                        variant="primary"
                        disabled={!quizPreviewSelectedOption}
                        onClick={() => setQuizPreviewSubmitted(true)}
                      >
                        Submit Answer
                      </Key>
                    ) : (
                      <Key
                        variant="primary"
                        onClick={() => {
                          setActiveQuizPreview(null);
                          setQuizPreviewSelectedOption(null);
                          setQuizPreviewSubmitted(false);
                          if (videoRef.current) {
                            videoRef.current.play().then(() => setPlaying(true)).catch(() => {});
                          }
                        }}
                      >
                        Resume Video ▶
                      </Key>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ── FrameRail Under Stage ── */}
          <FrameRail>
            {reviewMode === "quick" ? (
              <>
                <Key
                  on={playing}
                  onClick={togglePlay}
                  className="w-7 h-7 !p-0"
                  title={playing ? "Pause" : "Play"}
                >
                  {playing ? "⏸" : "▶"}
                </Key>

                <span className="font-[var(--font-mono)] text-[11.5px] text-[var(--t0)] tabular-nums ml-2">
                  {fmt(currentTime)}
                </span>
                <span className="font-[var(--font-mono)] text-[10px] text-[var(--t2)] tabular-nums mr-2">
                  / {fmt(videoDuration)}
                </span>

                <div className="flex-1" />

                {/* Cut actions */}
                <div className="flex items-center gap-1">
                  <span className="font-[var(--font-panel)] text-[9px] uppercase tracking-[0.09em] text-[var(--t3)] mr-1">
                    Cut
                  </span>
                  <Key onClick={handleTrimStart} title="Trim Start at playhead">
                    [ Trim
                  </Key>
                  <Key onClick={handleSplit} title="Split at playhead">
                    ✂ Split
                  </Key>
                  <Key onClick={handleTrimEnd} title="Trim End at playhead">
                    Trim ]
                  </Key>
                  <Key
                    on={selectedSegment?.deleted}
                    onClick={handleToggleExclude}
                    title="Toggle Exclude / Keep"
                  >
                    {selectedSegment?.deleted ? "Restore" : "Exclude"}
                  </Key>
                </div>
              </>
            ) : (
              <>
                {/* Refine FrameRail */}
                <span className="font-[var(--font-panel)] text-[9px] uppercase tracking-[0.09em] text-[var(--t3)] mr-1">
                  Source
                </span>
                <Tag
                  on={selectedSource === "screen"}
                  onClick={() => setSelectedSource("screen")}
                >
                  Screen
                </Tag>
                <Tag
                  on={selectedSource === "camera"}
                  onClick={() => setSelectedSource("camera")}
                >
                  Camera
                </Tag>

                <div className="h-4 w-[1px] bg-[var(--ln)] mx-2" />

                <span className="font-[var(--font-panel)] text-[9px] uppercase tracking-[0.09em] text-[var(--t3)] mr-1">
                  Ease
                </span>
                <span className="font-[var(--font-mono)] text-[10px] text-[var(--t2)]">
                  {easeMs} ms
                </span>

                <div className="flex-1" />

                <span className="font-[var(--font-mono)] text-[10px] text-[var(--t2)]">
                  raw screen 1920×1080 available
                </span>
              </>
            )}
          </FrameRail>
        </div>

        {/* ── Right SidePanel ── */}
        <SidePanel className="w-64 shrink-0">
          <div className="p-3 flex flex-col gap-3 h-full overflow-y-auto">
            {reviewMode === "quick" ? (
              <>
                {/* Smart Trim Card */}
                <div>
                  <span className="font-[var(--font-panel)] text-[9px] uppercase tracking-[0.09em] text-[var(--t3)] font-bold block mb-1">
                    Smart trim
                  </span>
                  <Card>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[var(--t0)]">
                          {isScanningSilences
                            ? "Analyzing pauses..."
                            : `${detectedSilences.length} pauses found`}
                        </span>
                        {isScanningSilences && (
                          <span className="inline-block w-3 h-3 border-2 border-[var(--sel)] border-t-transparent rounded-full animate-spin shrink-0" />
                        )}
                      </div>
                      <span className="font-[var(--font-mono)] text-[10px] text-[var(--armed)]">
                        {isScanningSilences ? "..." : fmtSec(pausedTimeMs)}
                      </span>
                    </div>

                    <div className="flex gap-1 mb-2">
                      <Tag
                        on={trimSensitivity === "light"}
                        onClick={() => setTrimSensitivity("light")}
                      >
                        Light
                      </Tag>
                      <Tag
                        on={trimSensitivity === "balanced"}
                        onClick={() => setTrimSensitivity("balanced")}
                      >
                        Balanced
                      </Tag>
                      <Tag
                        on={trimSensitivity === "hard"}
                        onClick={() => setTrimSensitivity("hard")}
                      >
                        Hard
                      </Tag>
                    </div>

                    <p className="text-[10px] text-[var(--t2)] m-0 leading-relaxed min-h-[28px]">
                      {trimSensitivity === "light" && "Cuts long dead-air pauses (>1.5s)."}
                      {trimSensitivity === "balanced" && "Cuts natural speech pauses (>1.0s) while preserving cadence."}
                      {trimSensitivity === "hard" && "Tight pause removal (>0.6s) for maximum pacing."}
                    </p>

                    <div className="flex gap-1.5 mt-3">
                      <Key
                        variant="primary"
                        disabled={detectedSilences.length === 0 || isScanningSilences}
                        onClick={() => {
                          const silenceIds = detectedSilences.map((s) => s.id);
                          applySilenceCuts(silenceIds);
                          setDetectedSilences([]);
                        }}
                      >
                        Apply all
                      </Key>
                      <Key
                        variant="default"
                        disabled={detectedSilences.length === 0 || isScanningSilences}
                        onClick={() => {
                          if (detectedSilences.length > 0) {
                            const idx = silenceStepIndex % detectedSilences.length;
                            seekTo(detectedSilences[idx].startMs);
                            setSilenceStepIndex(idx + 1);
                          }
                        }}
                      >
                        {detectedSilences.length > 1
                          ? `Step (${(silenceStepIndex % detectedSilences.length) + 1}/${detectedSilences.length})`
                          : "Step through"}
                      </Key>
                    </div>
                  </Card>
                </div>

                {/* Chapters Card */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-[var(--font-panel)] text-[9px] uppercase tracking-[0.09em] text-[var(--t3)] font-bold">
                      Chapters
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        addChapter({
                          id: `ch_${Date.now()}`,
                          timestamp: currentTime,
                          label: `Chapter ${chapters.length + 1}`,
                        })
                      }
                      className="text-[9px] font-mono text-[var(--sel)] hover:underline"
                    >
                      + Add
                    </button>
                  </div>
                  <Card className="p-2 flex flex-col gap-1.5 max-h-36 overflow-y-auto">
                    {chapters.length > 0 ? (
                      chapters.map((ch) => (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between text-[10px] cursor-pointer hover:text-[var(--t0)]"
                          onClick={() => seekTo(ch.timestamp)}
                        >
                          <span className="font-[var(--font-mono)] text-[var(--t3)]">
                            {fmt(ch.timestamp)}
                          </span>
                          <span className="truncate text-[var(--t1)] ml-2">
                            {ch.label}
                          </span>
                        </div>
                      ))
                    ) : (
                      <span className="text-[10px] text-[var(--t3)]">
                        No chapters set
                      </span>
                    )}
                  </Card>
                </div>

                {/* Quiz Checkpoints Card */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-[var(--font-panel)] text-[9px] uppercase tracking-[0.09em] text-[var(--t3)] font-bold">
                      Quiz Checkpoints
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingQuizCheckpoint(null);
                        setQuizModalOpen(true);
                      }}
                      className="text-[9px] font-mono text-[var(--sel)] hover:underline"
                    >
                      + Add Quiz
                    </button>
                  </div>
                  <Card className="p-2 flex flex-col gap-1.5 max-h-28 overflow-y-auto">
                    {quizCheckpoints.length > 0 ? (
                      quizCheckpoints.map((q) => (
                        <div
                          key={q.id}
                          className="flex items-center justify-between text-[10px] cursor-pointer hover:text-[var(--t0)]"
                          onClick={() => {
                            setEditingQuizCheckpoint(q);
                            setQuizModalOpen(true);
                          }}
                        >
                          <span className="font-[var(--font-mono)] text-[var(--t3)]">
                            {fmt(q.timestampMs)}
                          </span>
                          <span className="truncate text-[var(--t1)] ml-2">
                            {q.title}
                          </span>
                        </div>
                      ))
                    ) : (
                      <span className="text-[10px] text-[var(--t3)]">
                        No quiz checkpoints
                      </span>
                    )}
                  </Card>
                </div>

                {/* Stream Copy Cost Card — reflects the real export.rs
                    eligibility check (willStreamCopy), not a hardcoded
                    assumption. Flips to the Refine-style amber warning the
                    moment a watermark (or anything else Refine-only) is set. */}
                <Card variant={streamCopyEligible ? "good" : undefined} className={`mt-auto ${streamCopyEligible ? "" : "border-[var(--armed)] bg-[var(--armed)]/10"}`}>
                  <div className="flex items-center justify-between mb-1">
                    <span className={`font-bold text-[11px] ${streamCopyEligible ? "text-[var(--good)]" : "text-[var(--armed)]"}`}>
                      {streamCopyEligible ? "Stream copy" : "Re-composite"}
                    </span>
                    <span className={`font-[var(--font-mono)] text-[10px] ${streamCopyEligible ? "text-[var(--good)]" : "text-[var(--armed)]"}`}>
                      {streamCopyEligible ? "≈ 8 s" : "≈ 4 min"}
                    </span>
                  </div>
                  <p className="text-[10px] text-[var(--t2)] m-0 leading-relaxed">
                    {streamCopyEligible
                      ? "Nothing spatial changed, so the video is copied rather than re-encoded. No generation loss."
                      : "A watermark or other Refine-only feature is set, so this export re-encodes rather than stream-copying."}
                  </p>
                </Card>
              </>
            ) : (
              <>
                {/* Refine Mode Side Panel Controls */}
                <div>
                  <span className="font-[var(--font-panel)] text-[9px] uppercase tracking-[0.09em] text-[var(--t3)] font-bold block mb-1">
                    Block · {fmt(currentTime)}
                  </span>
                  <Card selected={true}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] text-[var(--t2)]">Zoom</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="range"
                          min="1"
                          max="3"
                          step="0.1"
                          value={zoomLevel}
                          onChange={(e) => setZoomLevel(parseFloat(e.target.value))}
                          className="w-16 h-1 accent-[var(--sel)]"
                        />
                        <span className="font-[var(--font-mono)] text-[10px] text-[var(--t0)] w-8 text-right">
                          {zoomLevel.toFixed(1)}×
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] text-[var(--t2)]">Camera</span>
                      <select
                        value={cameraPos}
                        onChange={(e) => setCameraPos(e.target.value as any)}
                        className="bg-[var(--g2)] border border-[var(--ln)] rounded px-1 text-[9px] text-[var(--t0)] font-mono"
                      >
                        <option value="lower-left">Lower-left</option>
                        <option value="lower-right">Lower-right</option>
                        <option value="upper-left">Upper-left</option>
                        <option value="upper-right">Upper-right</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[var(--t2)]">Ease in / out</span>
                      <span className="font-[var(--font-mono)] text-[10px] text-[var(--t0)]">
                        {easeMs} ms
                      </span>
                    </div>
                  </Card>
                </div>

                {/* Audio Balance Card */}
                <div>
                  <span className="font-[var(--font-panel)] text-[9px] uppercase tracking-[0.09em] text-[var(--t3)] font-bold block mb-1">
                    Audio balance
                  </span>
                  <Card>
                    <div className="mb-2">
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-[var(--t2)]">Mic</span>
                        <span className="font-mono text-[9px] text-[var(--t0)]">
                          {micGainDb > 0 ? `+${micGainDb.toFixed(1)}` : micGainDb.toFixed(1)} dB
                        </span>
                      </div>
                      <input
                        type="range"
                        min="-24"
                        max="12"
                        step="0.5"
                        value={micGainDb}
                        onChange={(e) => setMicGainDb(parseFloat(e.target.value))}
                        className="w-full h-1 accent-[var(--good)]"
                      />
                    </div>

                    <div className="mb-2.5">
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-[var(--t2)]">System</span>
                        <span className="font-mono text-[9px] text-[var(--t0)]">
                          {systemGainDb > 0 ? `+${systemGainDb.toFixed(1)}` : systemGainDb.toFixed(1)} dB
                        </span>
                      </div>
                      <input
                        type="range"
                        min="-24"
                        max="12"
                        step="0.5"
                        value={systemGainDb}
                        onChange={(e) => setSystemGainDb(parseFloat(e.target.value))}
                        className="w-full h-1 accent-[var(--sel)]"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-[var(--ln)]">
                      <span className="text-[10px] text-[var(--t2)]">
                        Normalise to −16 LUFS
                      </span>
                      <input
                        type="checkbox"
                        checked={normaliseLufs}
                        onChange={(e) => setNormaliseLufs(e.target.checked)}
                        className="accent-[var(--sel)]"
                      />
                    </div>
                  </Card>
                </div>

                {/* Re-composite Cost Card */}
                <Card variant="armed" className="mt-auto">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-[11px] text-[var(--armed)]">
                      Re-composite
                    </span>
                    <span className="font-[var(--font-mono)] text-[10px] text-[var(--armed)]">
                      ≈ 4 min
                    </span>
                  </div>
                  <p className="text-[10px] text-[var(--t2)] m-0 leading-relaxed">
                    Layout and zoom changed, so the picture is rebuilt from the raw sources and encoded again.
                  </p>
                </Card>
              </>
            )}
          </div>
        </SidePanel>
      </div>

      {/* ═══════════ TIMELINE ═══════════ */}
      <Timeline
        mode="review"
        currentTimeMs={currentTime}
        durationMs={videoDuration}
        onSeek={seekTo}
        segments={activeSegments}
        selectedSegmentId={selectedSegmentId}
        onSelectSegment={setSelectedSegmentId}
        detectedSilences={detectedSilences}
        onCutSilence={handleCutSilence}
        quizCheckpoints={quizCheckpoints}
        onSelectQuizCheckpoint={handleSelectQuizCheckpoint}
        zoomBlocks={reviewZoomBlocks}
        audioWaveform={audioWaveform}
        enabledTracks={enabledTracks}
        className="h-40 shrink-0"
      />

      {/* ═══════════ EXPORT MODAL ═══════════ */}
      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        exportMode={reviewMode}
      />

      {/* ═══════════ QUIZ MODAL ═══════════ */}
      {quizModalOpen && (
        <QuizModal
          initialCheckpoint={editingQuizCheckpoint}
          timestampMs={currentTime}
          onClose={() => {
            setQuizModalOpen(false);
            setEditingQuizCheckpoint(null);
          }}
          onSave={(checkpoint) => {
            if (editingQuizCheckpoint) {
              updateQuizCheckpoint(checkpoint.id, checkpoint);
            } else {
              addQuizCheckpoint(checkpoint);
            }
            setQuizModalOpen(false);
            setEditingQuizCheckpoint(null);
          }}
          onDelete={(id) => {
            removeQuizCheckpoint(id);
            setQuizModalOpen(false);
            setEditingQuizCheckpoint(null);
          }}
        />
      )}

      {/* ── Discard Confirmation Modal ── */}
      {showDiscardConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="bg-[var(--g1)] border border-[var(--ln)] rounded-[var(--r-lg)] p-5 max-w-sm w-full shadow-2xl flex flex-col gap-3">
            <h3 className="text-[13px] font-bold text-[var(--t0)] uppercase tracking-wider font-[var(--font-panel)]">
              Discard Recording?
            </h3>
            <p className="text-[11px] text-[var(--t2)] leading-relaxed">
              Are you sure you want to discard this lecture session? All unsaved edits, trims, and chapters will be permanently lost.
            </p>
            <div className="flex justify-end gap-2 mt-2">
              <Key variant="default" onClick={() => setShowDiscardConfirm(false)}>
                Cancel
              </Key>
              <Key variant="stop" onClick={handleDiscard}>
                Discard Session
              </Key>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
