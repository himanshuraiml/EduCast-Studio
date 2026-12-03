import { describe, it, expect, beforeEach } from "vitest";
import { useDevices } from "../useDevices";

describe("useDevices", () => {
  beforeEach(() => {
    useDevices.setState({
      cameras: [],
      microphones: [],
      selectedCameraId: null,
      selectedMicId: null,
      screenStream: null,
      micStream: null,
    });
  });

  it("stores device lists and selections", () => {
    useDevices.getState().setCameras([{ deviceId: "c1", label: "Cam", kind: "videoinput" }]);
    useDevices.getState().setSelectedCamera("c1");
    useDevices.getState().setMicrophones([{ deviceId: "m1", label: "Mic", kind: "audioinput" }]);
    useDevices.getState().setSelectedMic("m1");
    const s = useDevices.getState();
    expect(s.cameras).toHaveLength(1);
    expect(s.selectedCameraId).toBe("c1");
    expect(s.selectedMicId).toBe("m1");
  });

  it("no longer carries MediaStream camera sources (native multi-camera lives in useCameras)", () => {
    const keys = Object.keys(useDevices.getState());
    expect(keys).not.toContain("cameraSources");
    expect(keys).not.toContain("cameraStream");
    expect(keys).not.toContain("activeCameraSourceId");
  });

  it("holds screen and mic streams", () => {
    const stream = {} as MediaStream;
    useDevices.getState().setScreenStream(stream);
    useDevices.getState().setMicStream(stream);
    expect(useDevices.getState().screenStream).toBe(stream);
    expect(useDevices.getState().micStream).toBe(stream);
  });
});
