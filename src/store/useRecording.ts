import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  RecordingState,
  ChapterMarker,
  LayoutId,
  VideoSegment,
  SlideMarker,
  QuizCheckpoint,
  DetectedSilence,
  StorageStats,
} from "../types";

function generateId(): string {
  return crypto.randomUUID();
}

interface RecordingStore {
  state: RecordingState;
  elapsedMs: number;
  sessionId: string | null;
  chapters: ChapterMarker[];
  activeLayout: LayoutId;
  recordingBlob: Blob | null;
  /** Filesystem path of the finished program MP4 (Tauri). Streamed via the asset protocol instead of loading a Blob. */
  programPath: string | null;
  recordingDuration: number;
  activeSegments: VideoSegment[];
  quizCheckpoints: QuizCheckpoint[];
  detectedSilences: DetectedSilence[];
  captureRawSources: boolean;
  storageStats: StorageStats | null;
  /** Set after stop() when raw capture was requested but did not actually produce a raw file. */
  rawCaptureFailed: boolean;
  setState: (s: RecordingState) => void;
  setElapsed: (ms: number) => void;
  setSessionId: (id: string | null) => void;
  setChapters: (chapters: ChapterMarker[]) => void;
  setCaptureRawSources: (capture: boolean) => void;
  setStorageStats: (stats: StorageStats | null) => void;
  setRawCaptureFailed: (failed: boolean) => void;
  syncChaptersFromSlides: (slideMarkers: SlideMarker[]) => void;
  addChapter: (marker: ChapterMarker) => void;
  removeChapter: (id: string) => void;
  renameChapter: (id: string, label: string) => void;
  addQuizCheckpoint: (checkpoint: QuizCheckpoint) => void;
  updateQuizCheckpoint: (id: string, updates: Partial<QuizCheckpoint>) => void;
  removeQuizCheckpoint: (id: string) => void;
  setDetectedSilences: (silences: DetectedSilence[]) => void;
  applySilenceCuts: (silenceIds?: string[]) => void;
  resetSession: () => void;
  setRecordingBlob: (blob: Blob | null, durationMs?: number) => void;
  setProgramPath: (path: string | null) => void;
  initSegments: (durationMs: number) => void;
  splitSegmentAt: (timeMs: number) => void;
  toggleSegmentDeleted: (id: string) => void;
  trimStartAt: (timeMs: number) => void;
  trimEndAt: (timeMs: number) => void;
  getActiveRanges: () => { startMs: number; endMs: number }[];
}

export const useRecording = create<RecordingStore>()(
  persist(
    (set, get) => ({
  state: "idle",
  elapsedMs: 0,
  sessionId: null,
  chapters: [],
  activeLayout: 1,
  recordingBlob: null,
  programPath: null,
  recordingDuration: 0,
  activeSegments: [],
  quizCheckpoints: [],
  detectedSilences: [],
  captureRawSources: true,
  storageStats: null,
  rawCaptureFailed: false,

  setState: (state) => set({ state }),
  setElapsed: (elapsedMs) => set({ elapsedMs }),
  setSessionId: (sessionId) => set({ sessionId }),
  setChapters: (chapters) =>
    set({ chapters: [...chapters].sort((a, b) => a.timestamp - b.timestamp) }),
  setCaptureRawSources: (captureRawSources) => set({ captureRawSources }),
  setStorageStats: (storageStats) => set({ storageStats }),
  setRawCaptureFailed: (rawCaptureFailed) => set({ rawCaptureFailed }),
  syncChaptersFromSlides: (slideMarkers) => {
    const generatedChapters: ChapterMarker[] = slideMarkers
      .map((sm) => ({
        id: sm.id || crypto.randomUUID(),
        timestamp: sm.timestamp,
        label: sm.title || `Slide ${sm.slideIndex}`,
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
    set({ chapters: generatedChapters });
  },
  addChapter: (marker) =>
    set((s) => ({ chapters: [...s.chapters, marker].sort((a, b) => a.timestamp - b.timestamp) })),
  removeChapter: (id) =>
    set((s) => ({ chapters: s.chapters.filter((c) => c.id !== id) })),
  renameChapter: (id, label) =>
    set((s) => ({ chapters: s.chapters.map((c) => (c.id === id ? { ...c, label } : c)) })),
  addQuizCheckpoint: (checkpoint) =>
    set((s) => ({
      quizCheckpoints: [...s.quizCheckpoints, checkpoint].sort(
        (a, b) => a.timestampMs - b.timestampMs
      ),
    })),
  updateQuizCheckpoint: (id, updates) =>
    set((s) => ({
      quizCheckpoints: s.quizCheckpoints
        .map((q) => (q.id === id ? { ...q, ...updates } : q))
        .sort((a, b) => a.timestampMs - b.timestampMs),
    })),
  removeQuizCheckpoint: (id) =>
    set((s) => ({
      quizCheckpoints: s.quizCheckpoints.filter((q) => q.id !== id),
    })),
  setDetectedSilences: (detectedSilences) => set({ detectedSilences }),
  applySilenceCuts: (silenceIds) =>
    set((s) => {
      const silencesToApply = silenceIds
        ? s.detectedSilences.filter((d) => silenceIds.includes(d.id))
        : s.detectedSilences;

      if (silencesToApply.length === 0 || s.activeSegments.length === 0) return {};

      const sortedSilences = [...silencesToApply].sort((a, b) => a.startMs - b.startMs);
      let currentSegments = [...s.activeSegments];

      for (const silence of sortedSilences) {
        const sStart = Math.round(silence.startMs);
        const sEnd = Math.round(silence.endMs);
        if (sEnd <= sStart) continue;

        const nextSegments: VideoSegment[] = [];
        for (const seg of currentSegments) {
          if (seg.deleted) {
            nextSegments.push(seg);
            continue;
          }

          const overlapStart = Math.max(seg.startMs, sStart);
          const overlapEnd = Math.min(seg.endMs, sEnd);

          if (overlapStart >= overlapEnd) {
            nextSegments.push(seg);
          } else {
            if (seg.startMs < overlapStart) {
              nextSegments.push({
                id: generateId(),
                startMs: seg.startMs,
                endMs: overlapStart,
                deleted: false,
              });
            }
            nextSegments.push({
              id: generateId(),
              startMs: overlapStart,
              endMs: overlapEnd,
              deleted: true,
            });
            if (seg.endMs > overlapEnd) {
              nextSegments.push({
                id: generateId(),
                startMs: overlapEnd,
                endMs: seg.endMs,
                deleted: false,
              });
            }
          }
        }
        currentSegments = nextSegments;
      }

      return { activeSegments: currentSegments };
    }),
  resetSession: () =>
    set({
      state: "idle",
      elapsedMs: 0,
      sessionId: null,
      chapters: [],
      recordingBlob: null,
      programPath: null,
      recordingDuration: 0,
      activeSegments: [],
      quizCheckpoints: [],
      detectedSilences: [],
      rawCaptureFailed: false,
    }),

  setProgramPath: (programPath) => set({ programPath }),

  setRecordingBlob: (blob, durationMs) =>
    set((s) => {
      const dur = durationMs ?? s.recordingDuration;
      const initialSegs =
        dur > 0 && s.activeSegments.length === 0
          ? [{ id: generateId(), startMs: 0, endMs: dur, deleted: false }]
          : s.activeSegments;
      return {
        recordingBlob: blob,
        recordingDuration: dur,
        activeSegments: initialSegs,
      };
    }),

  initSegments: (durationMs) =>
    set({
      recordingDuration: durationMs,
      activeSegments:
        durationMs > 0
          ? [{ id: generateId(), startMs: 0, endMs: durationMs, deleted: false }]
          : [],
    }),

  splitSegmentAt: (timeMs) =>
    set((s) => {
      const roundedTime = Math.round(timeMs);
      const seg = s.activeSegments.find(
        (seg) => seg.startMs < roundedTime && seg.endMs > roundedTime && !seg.deleted
      );
      if (!seg) return {};
      const idx = s.activeSegments.indexOf(seg);
      const newSegments = [...s.activeSegments];
      newSegments.splice(
        idx,
        1,
        { ...seg, endMs: roundedTime },
        { id: generateId(), startMs: roundedTime, endMs: seg.endMs, deleted: false }
      );
      return { activeSegments: newSegments };
    }),

  toggleSegmentDeleted: (id) =>
    set((s) => ({
      activeSegments: s.activeSegments.map((seg) =>
        seg.id === id ? { ...seg, deleted: !seg.deleted } : seg
      ),
    })),

  trimStartAt: (timeMs) =>
    set((s) => {
      const roundedTime = Math.round(timeMs);
      if (roundedTime <= 0 || s.activeSegments.length === 0) return {};
      const newSegments: VideoSegment[] = [];
      for (const seg of s.activeSegments) {
        if (seg.endMs <= roundedTime) {
          // Entirely before playhead -> delete
          newSegments.push({ ...seg, deleted: true });
        } else if (seg.startMs < roundedTime && seg.endMs > roundedTime) {
          // Straddles playhead -> split into deleted before, active after
          newSegments.push({ ...seg, endMs: roundedTime, deleted: true });
          newSegments.push({
            id: generateId(),
            startMs: roundedTime,
            endMs: seg.endMs,
            deleted: seg.deleted,
          });
        } else {
          // Entirely at or after playhead -> retain current status
          newSegments.push(seg);
        }
      }
      return { activeSegments: newSegments };
    }),

  trimEndAt: (timeMs) =>
    set((s) => {
      const roundedTime = Math.round(timeMs);
      if (s.activeSegments.length === 0) return {};
      const newSegments: VideoSegment[] = [];
      for (const seg of s.activeSegments) {
        if (seg.startMs >= roundedTime) {
          // Entirely at or after playhead -> delete
          newSegments.push({ ...seg, deleted: true });
        } else if (seg.startMs < roundedTime && seg.endMs > roundedTime) {
          // Straddles playhead -> split into active before, deleted after
          newSegments.push({
            id: generateId(),
            startMs: seg.startMs,
            endMs: roundedTime,
            deleted: seg.deleted,
          });
          newSegments.push({ ...seg, startMs: roundedTime, deleted: true });
        } else {
          // Entirely before playhead -> retain current status
          newSegments.push(seg);
        }
      }
      return { activeSegments: newSegments };
    }),

  getActiveRanges: () => {
    const { activeSegments } = get();
    return activeSegments
      .filter((seg) => !seg.deleted)
      .map((seg) => ({ startMs: seg.startMs, endMs: seg.endMs }));
  },
    }),
    {
      name: "educast-recording-prefs",
      partialize: (state) => ({ captureRawSources: state.captureRawSources }),
    }
  )
);
