import { create } from "zustand";
import type { CaptionLine, TeleprompterConfig } from "../types";

export interface ScriptSlideSection {
  slideIndex: number;
  title?: string;
  startIndex: number;
  endIndex: number;
  content: string;
}

export function parseScriptSlideSections(script: string): ScriptSlideSection[] {
  if (!script) return [];
  const regex = /\[Slide\s*(\d+)(?::\s*([^\]]+))?\]/gi;
  const matches: Array<{ slideIndex: number; title?: string; index: number; matchLen: number }> = [];
  let m: RegExpExecArray | null;

  while ((m = regex.exec(script)) !== null) {
    matches.push({
      slideIndex: parseInt(m[1], 10),
      title: m[2]?.trim(),
      index: m.index,
      matchLen: m[0].length,
    });
  }

  if (matches.length === 0) {
    return [
      {
        slideIndex: 1,
        startIndex: 0,
        endIndex: script.length,
        content: script.trim(),
      },
    ];
  }

  const sections: ScriptSlideSection[] = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const next = matches[i + 1];
    const startIndex = cur.index;
    const contentStart = cur.index + cur.matchLen;
    const endIndex = next ? next.index : script.length;
    const content = script.slice(contentStart, endIndex).trim();

    sections.push({
      slideIndex: cur.slideIndex,
      title: cur.title,
      startIndex,
      endIndex,
      content,
    });
  }

  return sections;
}

interface CaptionsStore {
  lines: CaptionLine[];
  captionsEnabled: boolean;
  captionBackend: "whisper" | "webspeech" | null;
  teleprompter: TeleprompterConfig;
  scriptText: string;
  targetSlideIndex: number | null;
  jumpSignal: number;
  /** Epoch ms of the latest caption line; drives teleprompter auto-pause (also mirrored to the prompter window). */
  lastSpeechAt: number;
  addLine: (line: CaptionLine) => void;
  updateLine: (id: string, updates: Partial<CaptionLine>) => void;
  clearLines: () => void;
  setCaptionsEnabled: (enabled: boolean) => void;
  setCaptionBackend: (backend: "whisper" | "webspeech" | null) => void;
  setTeleprompter: (cfg: Partial<TeleprompterConfig>) => void;
  setScriptText: (text: string) => void;
  jumpToSlide: (slideIndex: number) => void;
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
    scrollPlaying: false,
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
  targetSlideIndex: null,
  jumpSignal: 0,
  lastSpeechAt: 0,
  teleprompter: getInitialTeleprompter(),
  addLine: (line) =>
    set((s) => ({ lines: [...s.lines, line].slice(-200), lastSpeechAt: Date.now() })),
  updateLine: (id, updates) =>
    set((s) => ({ lines: s.lines.map((l) => (l.id === id ? { ...l, ...updates } : l)) })),
  clearLines: () => set({ lines: [] }),
  setCaptionsEnabled: (captionsEnabled) => set({ captionsEnabled }),
  setCaptionBackend: (captionBackend) => set({ captionBackend }),
  setTeleprompter: (cfg) =>
    set((s) => {
      const next = { ...s.teleprompter, ...cfg };
      try {
        localStorage.setItem("educast_teleprompter_config", JSON.stringify(next));
      } catch (e) {
        console.error("Failed to persist teleprompter config", e);
      }
      return { teleprompter: next };
    }),
  setScriptText: (scriptText) => set({ scriptText }),
  jumpToSlide: (slideIndex: number) =>
    set((s) => ({ targetSlideIndex: slideIndex, jumpSignal: s.jumpSignal + 1 })),
}));
