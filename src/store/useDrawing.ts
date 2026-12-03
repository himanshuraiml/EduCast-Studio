import { create } from "zustand";
import { Stroke, StrokePoint } from "../types";
import { updateNativeStrokes, clearNativeStrokes } from "../services/nativeDevices";
import { useRecording } from "./useRecording";

export type DrawTool = "pen" | "eraser" | "stamp";

interface DrawingState {
  enabled: boolean;
  tool: DrawTool;
  color: string;
  strokeWidth: number;
  strokes: Stroke[];
  currentStroke: Stroke | null;
  /** Which educational stamp glyph (➔ ✓ ★ ⚠ ?) is armed while tool === "stamp". */
  pendingStamp: string | null;
  toggle: () => void;
  setEnabled: (v: boolean) => void;
  setTool: (t: DrawTool) => void;
  setPendingStamp: (s: string | null) => void;
  setColor: (c: string) => void;
  setStrokeWidth: (w: number) => void;
  startStroke: (point: StrokePoint) => void;
  appendPoint: (point: StrokePoint) => void;
  appendPoints: (points: StrokePoint[]) => void;
  endStroke: () => void;
  /** Places pendingStamp's shape at `center`, in the same coordinate space as `center` (normalized or absolute, matching Stroke.points' convention). */
  placeStamp: (center: StrokePoint, shapes: StrokePoint[][]) => void;
  clearStrokes: () => void;
  undoStroke: () => void;
}

let isUpdatingNative = false;
let pendingStrokesToSync: Stroke[] | null = null;

function syncStrokesToNative(strokes: Stroke[]) {
  if (isUpdatingNative) {
    pendingStrokesToSync = strokes;
    return;
  }
  isUpdatingNative = true;
  updateNativeStrokes(strokes)
    .catch((err) => {
      console.warn("Failed to sync strokes to native OBS overlay:", err);
    })
    .finally(() => {
      isUpdatingNative = false;
      if (pendingStrokesToSync !== null) {
        const next = pendingStrokesToSync;
        pendingStrokesToSync = null;
        syncStrokesToNative(next);
      }
    });
}

export const useDrawing = create<DrawingState>((set, get) => ({
  enabled: false,
  tool: "pen",
  color: "#ef4444",
  strokeWidth: 4,
  strokes: [],
  currentStroke: null,
  pendingStamp: null,
  toggle: () => set((s) => ({ enabled: !s.enabled })),
  setEnabled: (v) => set({ enabled: v }),
  setTool: (t) => set({ tool: t }),
  setPendingStamp: (s) => set({ pendingStamp: s }),
  setColor: (c) => set({ color: c }),
  setStrokeWidth: (w) => set({ strokeWidth: w }),
  startStroke: (point: StrokePoint) => {
    const { enabled, tool, color, strokeWidth } = get();
    if (!enabled) return;
    if (tool === "eraser") {
      // Find and remove any stroke near this point
      const remaining = get().strokes.filter((s) => {
        return !s.points.some(
          (p) => Math.hypot(p.x - point.x, p.y - point.y) < Math.max(20, s.width * 2)
        );
      });
      if (remaining.length !== get().strokes.length) {
        set({ strokes: remaining });
        syncStrokesToNative(remaining);
      }
      return;
    }
    const newStroke: Stroke = {
      id: crypto.randomUUID(),
      startMs: useRecording.getState().elapsedMs,
      endMs: null,
      points: [point],
      color,
      width: strokeWidth,
    };
    set({ currentStroke: newStroke });
  },
  appendPoints: (points: StrokePoint[]) => {
    const { tool, currentStroke } = get();
    if (!points || points.length === 0) return;
    if (tool === "eraser") {
      let remaining = get().strokes;
      for (const pt of points) {
        remaining = remaining.filter((s) => {
          return !s.points.some(
            (p) => Math.hypot(p.x - pt.x, p.y - pt.y) < Math.max(20, s.width * 2)
          );
        });
      }
      if (remaining.length !== get().strokes.length) {
        set({ strokes: remaining });
        syncStrokesToNative(remaining);
      }
      return;
    }
    if (!currentStroke) return;
    const newPoints: StrokePoint[] = [];
    let lastPoint = currentStroke.points[currentStroke.points.length - 1];
    for (const pt of points) {
      if (lastPoint) {
        const dx = pt.x - lastPoint.x;
        const dy = pt.y - lastPoint.y;
        // Skip points that are under 1.5px distance in normalized space to prevent mouse micro-jitter
        if (dx * dx + dy * dy < 0.0000006) {
          continue;
        }
      }
      newPoints.push(pt);
      lastPoint = pt;
    }
    if (newPoints.length === 0) return;
    const updated = {
      ...currentStroke,
      points: [...currentStroke.points, ...newPoints],
    };
    set({ currentStroke: updated });
  },
  appendPoint: (point: StrokePoint) => {
    get().appendPoints([point]);
  },
  endStroke: () => {
    const { currentStroke, strokes } = get();
    if (currentStroke && currentStroke.points.length > 0) {
      const nextStrokes = [...strokes, currentStroke];
      set({ strokes: nextStrokes, currentStroke: null });
      syncStrokesToNative(nextStrokes);
    } else {
      set({ currentStroke: null });
    }
  },
  placeStamp: (center: StrokePoint, shapes: StrokePoint[][]) => {
    const { strokes, color, strokeWidth } = get();
    const now = useRecording.getState().elapsedMs;
    const stamped: Stroke[] = shapes.map((shape) => ({
      id: crypto.randomUUID(),
      startMs: now,
      endMs: now,
      points: shape.map((p) => ({ x: center.x + p.x, y: center.y + p.y })),
      color,
      width: strokeWidth,
    }));
    const nextStrokes = [...strokes, ...stamped];
    set({ strokes: nextStrokes });
    syncStrokesToNative(nextStrokes);
  },
  clearStrokes: () => {
    set({ strokes: [], currentStroke: null });
    clearNativeStrokes().catch(() => {});
  },
  undoStroke: () => {
    const { strokes } = get();
    if (strokes.length === 0) return;
    const nextStrokes = strokes.slice(0, -1);
    set({ strokes: nextStrokes });
    syncStrokesToNative(nextStrokes);
  },
}));

