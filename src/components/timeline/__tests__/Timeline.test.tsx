import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Timeline from "../Timeline";
import { useRecording } from "../../../store/useRecording";
import { useLayout } from "../../../store/useLayout";
import { useSlidesStore } from "../../../store/useSlidesStore";
import { useOverlaysStore } from "../../../store/useOverlaysStore";
import { useDrawing } from "../../../store/useDrawing";

beforeEach(() => {
  useRecording.setState({
    state: "idle",
    elapsedMs: 0,
    sessionId: null,
    chapters: [
      { id: "ch1", timestamp: 10000, label: "Intro" },
      { id: "ch2", timestamp: 60000, label: "Deep Dive" },
    ],
    activeSegments: [
      { id: "seg1", startMs: 0, endMs: 30000, deleted: false },
      { id: "seg2", startMs: 30000, endMs: 45000, deleted: true },
      { id: "seg3", startMs: 45000, endMs: 90000, deleted: false },
    ],
    detectedSilences: [
      { id: "silence1", startMs: 30000, endMs: 40000, durationMs: 10000 },
    ],
    quizCheckpoints: [
      {
        id: "quiz1",
        timestampMs: 25000,
        title: "Checkpoint 1",
        question: "Is this clear?",
        type: "true-false",
        options: [
          { id: "o1", text: "Yes", isCorrect: true },
          { id: "o2", text: "No", isCorrect: false },
        ],
        requireCorrect: true,
        allowRetry: true,
      },
    ],
  });

  useLayout.setState({
    activeLayout: 1,
    layoutBlocks: [
      { id: "b1", layoutId: 1, startMs: 0, endMs: 40000 },
      { id: "b2", layoutId: 2, startMs: 40000, endMs: 90000 },
    ],
  });

  useSlidesStore.setState({
    slideMarkers: [
      { id: "s1", slideIndex: 1, title: "Welcome", timestamp: 0, endMs: 30000 },
      { id: "s2", slideIndex: 2, title: "Architecture", timestamp: 30000, endMs: 90000 },
    ],
  });

  useOverlaysStore.setState({
    overlays: [
      {
        id: "ov1",
        name: "Lower Third",
        url: "",
        startMs: 5000,
        endMs: 15000,
        x: 0,
        y: 0.8,
        w: 0.3,
        h: 0.1,
        opacity: 1,
        type: "image",
      },
    ],
  });

  useDrawing.setState({
    strokes: [
      {
        id: "strk1",
        startMs: 12000,
        endMs: 20000,
        color: "#ff0000",
        width: 3,
        points: [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }],
      },
    ],
  });
});

describe("Unified Timeline", () => {
  it("renders in recording mode with default recording tracks", () => {
    render(
      <Timeline
        mode="recording"
        currentTimeMs={15000}
        durationMs={90000}
      />
    );

    expect(screen.getByTestId("unified-timeline")).toBeInTheDocument();
    expect(screen.getByTestId("track-layout")).toBeInTheDocument();
    expect(screen.getByTestId("track-slides")).toBeInTheDocument();
    expect(screen.getByTestId("track-chapters")).toBeInTheDocument();
    expect(screen.getByTestId("track-overlays")).toBeInTheDocument();

    // Segments and Strokes should not be present in default recording mode
    expect(screen.queryByTestId("track-segments")).not.toBeInTheDocument();
    expect(screen.queryByTestId("track-strokes")).not.toBeInTheDocument();
  });

  it("renders in review mode with all post-recording tracks", () => {
    render(
      <Timeline
        mode="review"
        currentTimeMs={20000}
        durationMs={90000}
      />
    );

    expect(screen.getByTestId("track-segments")).toBeInTheDocument();
    expect(screen.getByTestId("track-layout")).toBeInTheDocument();
    expect(screen.getByTestId("track-slides")).toBeInTheDocument();
    expect(screen.getByTestId("track-chapters")).toBeInTheDocument();
    expect(screen.getByTestId("track-overlays")).toBeInTheDocument();
    expect(screen.getByTestId("track-strokes")).toBeInTheDocument();
    expect(screen.getByTestId("track-audio")).toBeInTheDocument();
  });

  it("renders collapsed view and triggers onCollapse", async () => {
    const onCollapse = vi.fn();
    const { rerender } = render(
      <Timeline
        mode="recording"
        currentTimeMs={0}
        durationMs={60000}
        collapsed={true}
        onCollapse={onCollapse}
      />
    );

    expect(screen.getByText("TIMELINE")).toBeInTheDocument();
    const expandBtn = screen.getByTitle("Expand timeline");
    expect(expandBtn).toBeInTheDocument();

    await userEvent.click(expandBtn);
    expect(onCollapse).toHaveBeenCalledWith(false);

    rerender(
      <Timeline
        mode="recording"
        currentTimeMs={0}
        durationMs={60000}
        collapsed={false}
        onCollapse={onCollapse}
      />
    );

    const collapseBtn = screen.getByTitle("Collapse timeline");
    await userEvent.click(collapseBtn);
    expect(onCollapse).toHaveBeenCalledWith(true);
  });

  it("renders segments with kept and removed visual styling and handles selection", async () => {
    const onSelectSegment = vi.fn();
    render(
      <Timeline
        mode="review"
        currentTimeMs={10000}
        durationMs={90000}
        selectedSegmentId="seg1"
        onSelectSegment={onSelectSegment}
      />
    );

    // Kept segment (Seg 1)
    expect(screen.getByText("Seg 1")).toBeInTheDocument();
    // Excluded segment (Seg 2)
    expect(screen.getByText("✂ Cut")).toBeInTheDocument();

    // Click segment to toggle selection
    const seg3 = screen.getByText("Seg 3");
    await userEvent.click(seg3);
    expect(onSelectSegment).toHaveBeenCalledWith("seg3");
  });

  it("renders detected silences on the audio track and handles cut clicks", async () => {
    const onCutSilence = vi.fn();
    render(
      <Timeline
        mode="review"
        currentTimeMs={10000}
        durationMs={90000}
        onCutSilence={onCutSilence}
      />
    );

    const silenceBtn = screen.getByText("SILENCE");
    expect(silenceBtn).toBeInTheDocument();

    await userEvent.click(silenceBtn);
    expect(onCutSilence).toHaveBeenCalledWith("silence1");
  });

  it("renders quiz checkpoints on the ruler and handles clicks", async () => {
    const onSelectQuiz = vi.fn();
    render(
      <Timeline
        mode="review"
        currentTimeMs={10000}
        durationMs={90000}
        onSelectQuizCheckpoint={onSelectQuiz}
      />
    );

    const quizPin = screen.getByTitle(/Quiz Checkpoint: Checkpoint 1/i);
    expect(quizPin).toBeInTheDocument();

    await userEvent.click(quizPin);
    expect(onSelectQuiz).toHaveBeenCalledWith(
      expect.objectContaining({ id: "quiz1", title: "Checkpoint 1" })
    );
  });

  it("handles seeking via scrubbing", () => {
    const onSeek = vi.fn();
    render(
      <Timeline
        mode="recording"
        currentTimeMs={0}
        durationMs={100000}
        onSeek={onSeek}
      />
    );

    const timelineEl = screen.getByTestId("unified-timeline");
    const rulerArea = timelineEl.querySelector(".cursor-pointer > .flex-1");
    expect(rulerArea).toBeTruthy();

    if (rulerArea) {
      vi.spyOn(rulerArea, "getBoundingClientRect").mockReturnValue({
        left: 100,
        top: 0,
        width: 1000,
        height: 24,
        right: 1100,
        bottom: 24,
        x: 100,
        y: 0,
        toJSON: () => {},
      });

      const ruler = timelineEl.querySelector(".cursor-pointer")!;
      fireEvent.mouseDown(ruler, { clientX: 600, button: 0 });
      // clientX 600 - left 100 = 500 / 1000 = 50% => 50000ms
      expect(onSeek).toHaveBeenCalledWith(50000);
    }
  });

  it("renders custom enabledTracks when specified", () => {
    render(
      <Timeline
        mode="review"
        currentTimeMs={0}
        durationMs={60000}
        enabledTracks={["layout", "audio"]}
      />
    );

    expect(screen.getByTestId("track-layout")).toBeInTheDocument();
    expect(screen.getByTestId("track-audio")).toBeInTheDocument();
    expect(screen.queryByTestId("track-segments")).not.toBeInTheDocument();
    expect(screen.queryByTestId("track-slides")).not.toBeInTheDocument();
    expect(screen.queryByTestId("track-chapters")).not.toBeInTheDocument();
  });
});
