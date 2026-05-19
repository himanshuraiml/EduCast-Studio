import { create } from "zustand";
import type { CaptionLine, TeleprompterConfig } from "../types";

interface CaptionsStore {
  lines: CaptionLine[];
  captionsEnabled: boolean;
  captionBackend: "whisper" | "webspeech" | null;
  teleprompter: TeleprompterConfig;
  scriptText: string;
  addLine: (line: CaptionLine) => void;
  updateLine: (id: string, updates: Partial<CaptionLine>) => void;
  clearLines: () => void;
  setCaptionsEnabled: (enabled: boolean) => void;
  setCaptionBackend: (backend: "whisper" | "webspeech" | null) => void;
  setTeleprompter: (cfg: Partial<TeleprompterConfig>) => void;
  setScriptText: (text: string) => void;
}

const getInitialTeleprompter = (): TeleprompterConfig => {
  const fallback: TeleprompterConfig = {
    speed: 3,
    opacity: 0.85,
    fontSize: 24,
    mirrored: false,
    visible: false,
    fontFamily: "sans",
    lineSpacing: "normal",
    alignment: "center",
    centerFocusHighlight: true,
    readingMarginGuide: false,
    readingCueColor: "#6366f1",
    autoPause: false,
    sensitivity: 7,
    pauseThreshold: 1.2,
  };
  try {
    const saved = localStorage.getItem("educast_teleprompter_config");
    if (saved) {
      return { ...fallback, ...JSON.parse(saved) };
    }
  } catch (e) {
    // Ignore SSR or other issues
  }
  return fallback;
};

export const useCaptions = create<CaptionsStore>((set) => ({
  lines: [],
  captionsEnabled: false,
  captionBackend: null,
  scriptText: "",
  teleprompter: getInitialTeleprompter(),
  addLine: (line) =>
    set((s) => ({ lines: [...s.lines, line].slice(-200) })),
  updateLine: (id, updates) =>
    set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, ...updates } : l)) })),
  clearLines: () => set({ lines: [] }),
  setCaptionsEnabled: (captionsEnabled) => set({ captionsEnabled }),
  setCaptionBackend: (captionBackend) => set({ captionBackend }),
  setTeleprompter: (cfg) =>
    set((s) => ({ teleprompter: { ...s.teleprompter, ...cfg } })),
  setScriptText: (scriptText) => set({ scriptText }),
}));
