import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import SoloStudioWorkspace from "../SoloStudioWorkspace";
import { useRecording } from "../../../store/useRecording";
import { useLayout } from "../../../store/useLayout";
import { useStudioSetup } from "../../../store/useStudioSetup";
import { useAudioMixer } from "../../../store/useAudioMixer";
import { useCameras } from "../../../store/useCameras";

describe("SoloStudioWorkspace", () => {
  beforeEach(() => {
    useStudioSetup.setState({
      inSetup: false,
    });
    useRecording.setState({
      state: "idle",
      elapsedMs: 0,
      sessionId: null,
      chapters: [],
      quizCheckpoints: [],
    });
    useLayout.setState({
      activeLayout: 1,
      zoomLevel: 1.0,
    });
    // Reset mixer mute state so tests don't leak into each other.
    useAudioMixer.setState((s) => ({
      inputs: s.inputs.map((i) => ({ ...i, muted: false })),
    }));
  });

  it("renders Master Broadcast Bar with Standby tally and START RECORD when idle", () => {
    render(<SoloStudioWorkspace />);
    expect(screen.getByText(/STANDBY/i)).toBeInTheDocument();
    expect(screen.getByText(/00:00:00/i)).toBeInTheDocument();
    expect(screen.getByText(/START RECORD/i)).toBeInTheDocument();
  });

  it("switches between Pre-Flight Staging and Live Studio modes", () => {
    render(<SoloStudioWorkspace />);
    
    // Switch to Staging
    const stagingBtn = screen.getByRole("button", { name: /staging/i });
    fireEvent.click(stagingBtn);
    expect(screen.getByText(/Check your setup/i)).toBeInTheDocument();
    
    // Click Enter studio
    const launchLiveBtn = screen.getByRole("button", { name: /Enter studio/i });
    expect(launchLiveBtn).toBeInTheDocument();
    fireEvent.click(launchLiveBtn);
    expect(screen.getByText(/Slides \+ PiP/i)).toBeInTheDocument();
  });

  it("switches scene layout presets via Director Dock", () => {
    render(<SoloStudioWorkspace />);
    
    // Click Code Walkthrough preset (layout 2)
    const codePreset = screen.getByText(/Code Walkthrough/i);
    fireEvent.click(codePreset);
    expect(useLayout.getState().activeLayout).toBe(2);

    // Click Speaker Focus preset (layout 3)
    const speakerPreset = screen.getByText(/Speaker Focus/i);
    fireEvent.click(speakerPreset);
    expect(useLayout.getState().activeLayout).toBe(3);
  });

  it("toggles microphone mute in the Audio Cockpit", () => {
    render(<SoloStudioWorkspace />);
    const muteBtn = screen.getByTitle(/Toggle Mic Mute/i);
    expect(muteBtn).toHaveTextContent("LIVE");

    fireEvent.click(muteBtn);
    expect(muteBtn).toHaveTextContent("UNMUTE");
  });

  it("Shift+M mutes the native mic input, not just the UI", () => {
    render(<SoloStudioWorkspace />);
    fireEvent.keyDown(window, { key: "M", code: "KeyM", shiftKey: true });
    expect(useAudioMixer.getState().inputs.find((i) => i.id === "mic")?.muted).toBe(true);
    expect(screen.getByTitle(/Toggle Mic Mute/i)).toHaveTextContent("UNMUTE");
    fireEvent.keyDown(window, { key: "M", code: "KeyM", shiftKey: true });
    expect(useAudioMixer.getState().inputs.find((i) => i.id === "mic")?.muted).toBe(false);
  });

  it("shows the camera switcher only with two or more cameras and Alt+digit cuts to one", () => {
    const cams = [
      { id: "a", label: "Front", live: true, index: 0 },
      { id: "b", label: "Overhead", live: false, index: 1 },
    ];
    // Keep the mount-time refresh() from replacing the fixture with the (empty) browser mock list.
    const realRefresh = useCameras.getState().refresh;
    useCameras.setState({ cameras: [cams[0]], liveId: "a", refresh: vi.fn().mockResolvedValue(undefined) });
    const { rerender } = render(<SoloStudioWorkspace />);
    expect(screen.queryByRole("button", { name: "Cam 2" })).not.toBeInTheDocument();

    act(() => useCameras.setState({ cameras: cams, liveId: "a" }));
    rerender(<SoloStudioWorkspace />);
    expect(screen.getByRole("button", { name: "Cam 1" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.keyDown(window, { key: "2", code: "Digit2", altKey: true });
    expect(useCameras.getState().liveId).toBe("b");
    // Alt+2 must not also switch the layout
    expect(useLayout.getState().activeLayout).toBe(1);
    expect(screen.getByRole("button", { name: "Cam 2" })).toHaveAttribute("aria-pressed", "true");
    useCameras.setState({ refresh: realRefresh, cameras: [], liveId: null });
  });

  it("renders REC tally and Pause / Finish controls when recording", () => {
    useRecording.setState({ state: "recording", elapsedMs: 35000 });
    render(<SoloStudioWorkspace />);
    expect(screen.getAllByText("REC").length).toBeGreaterThan(0);
    expect(screen.getByText(/00:00:35/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /PAUSE/i })).toBeInTheDocument();
  });
});


