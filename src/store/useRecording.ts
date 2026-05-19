import { create } from "zustand";
import type { RecordingState, ChapterMarker, LayoutId } from "../types";

interface RecordingStore {
  state: RecordingState;
  elapsedMs: number;
  sessionId: string | null;
  chapters: ChapterMarker[];
  activeLayout: LayoutId;
  setState: (s: RecordingState) => void;
  setElapsed: (ms: number) => void;
  setSessionId: (id: string | null) => void;
  addChapter: (marker: ChapterMarker) => void;
  removeChapter: (id: string) => void;
  renameChapter: (id: string, label: string) => void;
  resetSession: () => void;
}

export const useRecording = create<RecordingStore>((set) => ({
  state: "idle",
  elapsedMs: 0,
  sessionId: null,
  chapters: [],
  activeLayout: 1,
  setState: (state) => set({ state }),
  setElapsed: (elapsedMs) => set({ elapsedMs }),
  setSessionId: (sessionId) => set({ sessionId }),
  addChapter: (marker) =>
    set((s) => ({ chapters: [...s.chapters, marker].sort((a, b) => a.timestamp - b.timestamp) })),
  removeChapter: (id) =>
    set((s) => ({ chapters: s.chapters.filter((c) => c.id !== id) })),
  renameChapter: (id, label) =>
    set((s) => ({ chapters: s.chapters.map((c) => (c.id === id ? { ...c, label } : c)) })),
  resetSession: () => set({ state: "idle", elapsedMs: 0, sessionId: null, chapters: [] }),
}));
