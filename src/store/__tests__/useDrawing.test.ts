import { describe, it, expect, beforeEach, vi } from "vitest";
import { useDrawing } from "../useDrawing";

describe("useDrawing store", () => {
  beforeEach(() => {
    useDrawing.setState({
      enabled: false,
      tool: "pen",
      color: "#ef4444",
      strokeWidth: 4,
      strokes: [],
      currentStroke: null,
      canvasEl: null,
    });
  });

  it("toggles enabled state", () => {
    expect(useDrawing.getState().enabled).toBe(false);
    useDrawing.getState().toggle();
    expect(useDrawing.getState().enabled).toBe(true);
    useDrawing.getState().setEnabled(false);
    expect(useDrawing.getState().enabled).toBe(false);
  });

  it("handles drawing stroke lifecycle", () => {
    useDrawing.getState().setEnabled(true);

    useDrawing.getState().startStroke({ x: 10, y: 10, pressure: 0.5 });
    expect(useDrawing.getState().currentStroke).not.toBeNull();
    expect(useDrawing.getState().currentStroke?.points).toHaveLength(1);

    useDrawing.getState().appendPoint({ x: 20, y: 20, pressure: 0.8 });
    expect(useDrawing.getState().currentStroke?.points).toHaveLength(2);

    useDrawing.getState().appendPoints([
      { x: 30, y: 30, pressure: 0.7 },
      { x: 30.0001, y: 30.0001, pressure: 0.7 }, // micro-jitter, will be skipped
      { x: 40, y: 40, pressure: 0.9 },
    ]);
    expect(useDrawing.getState().currentStroke?.points).toHaveLength(4);

    useDrawing.getState().endStroke();
    expect(useDrawing.getState().currentStroke).toBeNull();
    expect(useDrawing.getState().strokes).toHaveLength(1);
    expect(useDrawing.getState().strokes[0].points).toHaveLength(4);
  });

  it("supports undo and clear strokes", () => {
    useDrawing.getState().setEnabled(true);

    useDrawing.getState().startStroke({ x: 10, y: 10, pressure: 0.5 });
    useDrawing.getState().endStroke();

    useDrawing.getState().startStroke({ x: 30, y: 30, pressure: 0.5 });
    useDrawing.getState().endStroke();

    expect(useDrawing.getState().strokes).toHaveLength(2);

    useDrawing.getState().undoStroke();
    expect(useDrawing.getState().strokes).toHaveLength(1);

    useDrawing.getState().clearStrokes();
    expect(useDrawing.getState().strokes).toHaveLength(0);
  });

  it("erases nearby strokes when using eraser tool", () => {
    useDrawing.getState().setEnabled(true);

    // Draw a stroke at (50, 50)
    useDrawing.getState().startStroke({ x: 50, y: 50, pressure: 0.5 });
    useDrawing.getState().endStroke();
    expect(useDrawing.getState().strokes).toHaveLength(1);

    // Switch to eraser and click near (50, 50)
    useDrawing.getState().setTool("eraser");
    useDrawing.getState().startStroke({ x: 52, y: 52, pressure: 0.5 });
    expect(useDrawing.getState().strokes).toHaveLength(0);
  });
});
