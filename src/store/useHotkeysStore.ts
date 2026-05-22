import { create } from "zustand";

export interface Shortcut {
  id: string;
  name: string;
  description: string;
  key: string;       // e.g. "Space", "m", "t", "1"
  code?: string;     // e.g. "Space"
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

interface HotkeysStore {
  shortcuts: Shortcut[];
  updateShortcut: (id: string, updates: Partial<Shortcut>) => void;
  resetShortcuts: () => void;
}

const DEFAULT_SHORTCUTS: Shortcut[] = [
  { id: "layout-1", name: "Layout 1", description: "Switch to Screen Focus layout", key: "1" },
  { id: "layout-2", name: "Layout 2", description: "Switch to Split Screen layout", key: "2" },
  { id: "layout-3", name: "Layout 3", description: "Switch to Picture-in-Picture layout", key: "3" },
  { id: "layout-4", name: "Layout 4", description: "Switch to Bottom Overlay layout", key: "4" },
  { id: "layout-5", name: "Layout 5", description: "Switch to Camera Only layout", key: "5" },
  { id: "layout-6", name: "Layout 6", description: "Switch to Whiteboard layout", key: "6" },
  { id: "toggle-record", name: "Toggle Recording", description: "Start, Pause, or Resume Recording", key: " ", code: "Space" },
  { id: "add-chapter", name: "Add Chapter Marker", description: "Place a chapter marker during recording", key: "m" },
  { id: "toggle-prompter", name: "Toggle Teleprompter", description: "Show or hide the Teleprompter script overlay", key: "t" },
  { id: "mirror-prompter", name: "Mirror Teleprompter", description: "Mirror the Teleprompter display horizontally", key: "m", ctrlKey: true, shiftKey: true },
  { id: "slide-next", name: "Next Slide", description: "Advance to the next slide in the active presentation", key: ".", code: "Period", ctrlKey: true },
  { id: "slide-prev", name: "Previous Slide", description: "Go back to the previous slide in the active presentation", key: ",", code: "Comma", ctrlKey: true },
];

export const useHotkeysStore = create<HotkeysStore>((set) => ({
  shortcuts: DEFAULT_SHORTCUTS,
  updateShortcut: (id, updates) =>
    set((s) => ({
      shortcuts: s.shortcuts.map((sh) => (sh.id === id ? { ...sh, ...updates } : sh)),
    })),
  resetShortcuts: () => set({ shortcuts: DEFAULT_SHORTCUTS }),
}));
