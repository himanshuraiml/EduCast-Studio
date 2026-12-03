import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../../services/nativeDevices", () => ({
  listAudioInputs: vi.fn(),
  addAudioInput: vi.fn(),
  removeAudioInput: vi.fn(),
  setAudioInputVolume: vi.fn().mockResolvedValue(undefined),
  setAudioInputMuted: vi.fn().mockResolvedValue(undefined),
  getAudioLevels: vi.fn(),
  getMicLevel: vi.fn(),
}));

import * as native from "../../services/nativeDevices";
import {
  useAudioMixer,
  startAudioPolling,
  stopAudioPolling,
  faderToVolume,
  volumeToFader,
  __resetAudioPollingForTests,
} from "../useAudioMixer";
import { useMicMeter } from "../useMicMeter";

const m = native as unknown as Record<string, ReturnType<typeof vi.fn>>;

describe("useAudioMixer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetAudioPollingForTests();
    useAudioMixer.setState({
      inputs: [
        { id: "mic", kind: "mic", label: "Teacher Mic", volume: 1, muted: false },
        { id: "system", kind: "system", label: "System Audio", volume: 1, muted: false },
      ],
      levels: {},
      levelsOk: false,
      error: null,
    });
    m.listAudioInputs.mockResolvedValue([]);
  });
  afterEach(() => {
    __resetAudioPollingForTests();
    vi.useRealTimers();
  });

  it("maps the fader position to a cubic volume and back", () => {
    expect(faderToVolume(1)).toBe(1);
    expect(faderToVolume(0.5)).toBeCloseTo(0.125);
    expect(volumeToFader(faderToVolume(0.7))).toBeCloseTo(0.7);
  });

  it("setMuted updates optimistically and calls the backend", async () => {
    await useAudioMixer.getState().setMuted("mic", true);
    expect(useAudioMixer.getState().inputs[0].muted).toBe(true);
    expect(m.setAudioInputMuted).toHaveBeenCalledWith("mic", true);
  });

  it("setMuted rolls back when the backend rejects", async () => {
    m.setAudioInputMuted.mockRejectedValueOnce("boom");
    await useAudioMixer.getState().setMuted("mic", true);
    expect(useAudioMixer.getState().inputs[0].muted).toBe(false);
    expect(useAudioMixer.getState().error).toBe("boom");
  });

  it("setVolume clamps and coalesces writes to the latest value", async () => {
    let release!: () => void;
    m.setAudioInputVolume.mockImplementationOnce(() => new Promise<void>((r) => (release = r)));
    useAudioMixer.getState().setVolume("mic", 0.5);
    useAudioMixer.getState().setVolume("mic", 0.3);
    useAudioMixer.getState().setVolume("mic", 7);
    expect(useAudioMixer.getState().inputs[0].volume).toBe(1);
    expect(m.setAudioInputVolume).toHaveBeenCalledTimes(1);
    release();
    await vi.waitFor(() => expect(m.setAudioInputVolume).toHaveBeenCalledTimes(2));
    expect(m.setAudioInputVolume).toHaveBeenLastCalledWith("mic", 1);
  });

  it("add refreshes the input list; remove drops it locally", async () => {
    const extra = { id: "audio-1", kind: "mic", label: "USB Mic", device_uid: "u1", volume: 1, muted: false };
    m.addAudioInput.mockResolvedValue(extra);
    m.listAudioInputs.mockResolvedValue([...useAudioMixer.getState().inputs, extra]);
    await useAudioMixer.getState().add("mic", "u1", "USB Mic");
    expect(m.addAudioInput).toHaveBeenCalledWith("mic", "u1", "USB Mic");
    expect(useAudioMixer.getState().inputs.map((i) => i.id)).toContain("audio-1");

    m.removeAudioInput.mockResolvedValue(undefined);
    await useAudioMixer.getState().remove("audio-1");
    expect(useAudioMixer.getState().inputs.map((i) => i.id)).not.toContain("audio-1");
  });

  it("runs ONE poller regardless of consumers and feeds useMicMeter without get_mic_level", async () => {
    vi.useFakeTimers();
    m.getAudioLevels.mockResolvedValue([
      { id: "mic", level: 0.4, db: -8 },
      { id: "system", level: 0.2, db: -14 },
    ]);
    startAudioPolling();
    startAudioPolling();
    await vi.advanceTimersByTimeAsync(70);
    expect(m.getAudioLevels).toHaveBeenCalledTimes(1);
    expect(useAudioMixer.getState().levels.system.level).toBe(0.2);
    expect(useMicMeter.getState()).toMatchObject({ level: 0.4, db: -8, ok: true });
    expect(m.getMicLevel).not.toHaveBeenCalled();

    stopAudioPolling();
    await vi.advanceTimersByTimeAsync(70);
    expect(m.getAudioLevels).toHaveBeenCalledTimes(2); // still one consumer
    stopAudioPolling();
    await vi.advanceTimersByTimeAsync(200);
    expect(m.getAudioLevels).toHaveBeenCalledTimes(2); // stopped
  });

  it("retries with backoff when the engine is not initialised, without surfacing an error", async () => {
    vi.useFakeTimers();
    const notReady = "engine not initialised — call init_recording_engine first";
    m.getAudioLevels.mockResolvedValue([]);
    m.listAudioInputs.mockRejectedValueOnce(notReady).mockRejectedValueOnce(notReady);
    const ok = [{ id: "mic", kind: "mic", label: "Real Mic", volume: 1, muted: false }];
    m.listAudioInputs.mockResolvedValue(ok);
    startAudioPolling();
    await vi.advanceTimersByTimeAsync(0);
    expect(m.listAudioInputs).toHaveBeenCalledTimes(1);
    expect(useAudioMixer.getState().error).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    expect(m.listAudioInputs).toHaveBeenCalledTimes(2);
    expect(useAudioMixer.getState().error).toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(m.listAudioInputs).toHaveBeenCalledTimes(3);
    expect(useAudioMixer.getState().inputs[0].label).toBe("Real Mic");
    await vi.advanceTimersByTimeAsync(5000);
    expect(m.listAudioInputs).toHaveBeenCalledTimes(3); // stops retrying once it succeeds
    stopAudioPolling();
  });

  it("still surfaces other refresh errors, and clears them on a successful list", async () => {
    m.listAudioInputs.mockRejectedValueOnce("disk on fire");
    await useAudioMixer.getState().refresh();
    expect(useAudioMixer.getState().error).toBe("disk on fire");
    m.listAudioInputs.mockResolvedValueOnce([]);
    await useAudioMixer.getState().refresh();
    expect(useAudioMixer.getState().error).toBeNull();
  });

  it("does not fabricate mic levels when get_audio_levels fails", async () => {
    vi.useFakeTimers();
    m.getAudioLevels.mockRejectedValue("nope");
    startAudioPolling();
    await vi.advanceTimersByTimeAsync(70);
    expect(useAudioMixer.getState().levels).toEqual({});
    expect(useAudioMixer.getState().levelsOk).toBe(false);
    stopAudioPolling();
  });
});
