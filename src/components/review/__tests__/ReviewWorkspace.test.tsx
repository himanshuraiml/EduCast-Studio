import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ReviewWorkspace from "../ReviewWorkspace";
import { useRecording } from "../../../store/useRecording";
import { useLayout } from "../../../store/useLayout";

// Mock URL.createObjectURL and revokeObjectURL
beforeEach(() => {
  global.URL.createObjectURL = vi.fn(() => "blob:mock-video-url");
  global.URL.revokeObjectURL = vi.fn();

  useRecording.setState({
    state: "reviewing",
    elapsedMs: 60000,
    recordingDuration: 60000,
    recordingBlob: new Blob(["dummy video"], { type: "video/webm" }),
    chapters: [{ id: "ch1", timestamp: 10000, label: "Introduction" }],
    activeSegments: [
      { id: "seg1", startMs: 0, endMs: 30000, deleted: false },
      { id: "seg2", startMs: 30000, endMs: 60000, deleted: false },
    ],
    detectedSilences: [
      { id: "silence1", startMs: 20000, endMs: 25000, durationMs: 5000 },
    ],
    quizCheckpoints: [],
  });

  useLayout.setState({
    activeLayout: 1,
    layoutBlocks: [
      { id: "b1", layoutId: 1, startMs: 0, endMs: 60000 },
    ],
  });
});

describe("ReviewWorkspace (Phase 6: Quick and Refine)", () => {
  it("renders Screen 03 (Quick mode) by default with stream-copy cost honesty", () => {
    render(<ReviewWorkspace />);

    // Deck elements
    expect(screen.getByText("LEC-01")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Quick" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Refine" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Quick" })).toHaveAttribute("aria-checked", "true");

    // Quick FrameRail cut actions
    expect(screen.getByTitle("Trim Start at playhead")).toBeInTheDocument();
    expect(screen.getByTitle("Split at playhead")).toBeInTheDocument();
    expect(screen.getByTitle("Trim End at playhead")).toBeInTheDocument();
    expect(screen.getByTitle("Toggle Exclude / Keep")).toBeInTheDocument();

    // Side panel: Smart Trim card
    expect(screen.getByText("Smart trim")).toBeInTheDocument();
    expect(screen.getByText("1 pauses found")).toBeInTheDocument();
    expect(screen.getByText("Apply all")).toBeInTheDocument();

    // Export cost card: Stream copy (Green)
    expect(screen.getByText("Stream copy")).toBeInTheDocument();
    expect(screen.getByText("≈ 8 s")).toBeInTheDocument();
    expect(
      screen.getByText(/Nothing spatial changed, so the video is copied rather than re-encoded/i)
    ).toBeInTheDocument();
  });

  it("switches to Screen 04 (Refine mode) with spatial controls and re-composite cost", async () => {
    const user = userEvent.setup();
    render(<ReviewWorkspace />);

    // Click Refine mode in Deck
    const refineRadio = screen.getByRole("radio", { name: "Refine" });
    await user.click(refineRadio);

    expect(refineRadio).toHaveAttribute("aria-checked", "true");

    // Refine FrameRail controls
    expect(screen.getByText("raw screen 1920×1080 available")).toBeInTheDocument();
    expect(screen.getByText("Ease")).toBeInTheDocument();
    expect(screen.getAllByText("300 ms").length).toBeGreaterThanOrEqual(1);

    // Refine SidePanel controls
    expect(screen.getByText("Audio balance")).toBeInTheDocument();
    expect(screen.getByText("Normalise to −16 LUFS")).toBeInTheDocument();
    expect(screen.getAllByText("Camera").length).toBeGreaterThanOrEqual(1);

    // Export cost card: Re-composite (Amber)
    expect(screen.getByText("Re-composite")).toBeInTheDocument();
    expect(screen.getByText("≈ 4 min")).toBeInTheDocument();
    expect(
      screen.getByText(/Layout and zoom changed, so the picture is rebuilt from the raw sources and encoded again/i)
    ).toBeInTheDocument();
  });

  it("handles splitting and excluding segments", async () => {
    const user = userEvent.setup();
    const { container } = render(<ReviewWorkspace />);

    // Simulate playhead at 15s
    const video = container.querySelector("video")!;
    fireEvent.timeUpdate(video, { target: { currentTime: 15 } });

    const splitBtn = screen.getByTitle("Split at playhead");
    await user.click(splitBtn);

    const segmentsAfterSplit = useRecording.getState().activeSegments;
    expect(segmentsAfterSplit.length).toBeGreaterThan(2);

    const excludeBtn = screen.getByTitle("Toggle Exclude / Keep");
    await user.click(excludeBtn);

    const updatedSegments = useRecording.getState().activeSegments;
    const hasDeleted = updatedSegments.some((s) => s.deleted);
    expect(hasDeleted).toBe(true);
  });

  it("applies silence cuts when clicking Apply all in Smart Trim", async () => {
    const user = userEvent.setup();
    render(<ReviewWorkspace />);

    const applyAllBtn = screen.getByText("Apply all");
    await user.click(applyAllBtn);

    const segments = useRecording.getState().activeSegments;
    // An exclusion cut should have been applied for the silence range
    expect(segments.some((s) => s.deleted)).toBe(true);
  });

  it("opens export modal when Export button is clicked", async () => {
    const user = userEvent.setup();
    render(<ReviewWorkspace />);

    const exportBtn = screen.getByRole("button", { name: /Export/i });
    await user.click(exportBtn);

    expect(screen.getByText("Export Lecture")).toBeInTheDocument();
  });
});
