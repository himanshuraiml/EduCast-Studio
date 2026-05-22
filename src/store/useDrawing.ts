import { create } from "zustand";

export type DrawTool = "pen" | "eraser";

interface DrawingState {
  enabled: boolean;
  tool: DrawTool;
  color: string;
  strokeWidth: number;
  canvasEl: HTMLCanvasElement | null;
  toggle: () => void;
  setEnabled: (v: boolean) => void;
  setTool: (t: DrawTool) => void;
  setColor: (c: string) => void;
  setStrokeWidth: (w: number) => void;
  setCanvasEl: (el: HTMLCanvasElement | null) => void;
}

export const useDrawing = create<DrawingState>((set) => ({
  enabled: false,
  tool: "pen",
  color: "#ef4444",
  strokeWidth: 4,
  canvasEl: null,
  toggle: () => set((s) => ({ enabled: !s.enabled })),
  setEnabled: (v) => set({ enabled: v }),
  setTool: (t) => set({ tool: t }),
  setColor: (c) => set({ color: c }),
  setStrokeWidth: (w) => set({ strokeWidth: w }),
  setCanvasEl: (el) => set({ canvasEl: el }),
}));
