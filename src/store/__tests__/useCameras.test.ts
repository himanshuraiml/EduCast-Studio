import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../services/multiCamera", () => ({
  listCameraInputs: vi.fn(),
  addCameraInput: vi.fn(),
  removeCameraInput: vi.fn(),
  setLiveCamera: vi.fn(),
}));

import * as mc from "../../services/multiCamera";
import { useCameras } from "../useCameras";

const m = mc as unknown as Record<string, ReturnType<typeof vi.fn>>;
const cam = (id: string, live: boolean, index: number) => ({ id, label: `Cam ${id}`, live, index });

describe("useCameras", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCameras.setState({ cameras: [], liveId: null, error: null });
  });

  it("refresh derives liveId from the live flag", async () => {
    m.listCameraInputs.mockResolvedValue([cam("a", false, 0), cam("b", true, 1)]);
    await useCameras.getState().refresh();
    expect(useCameras.getState().liveId).toBe("b");
  });

  it("add calls add_camera_input with the uid and refreshes", async () => {
    m.addCameraInput.mockResolvedValue(cam("a", true, 0));
    m.listCameraInputs.mockResolvedValue([cam("a", true, 0)]);
    expect(await useCameras.getState().add("a")).toBe(true);
    expect(m.addCameraInput).toHaveBeenCalledWith("a");
    expect(useCameras.getState().cameras).toHaveLength(1);
  });

  it("add reports failure (e.g. recording or cap) via error", async () => {
    m.addCameraInput.mockRejectedValue("Maximum of 3 cameras");
    expect(await useCameras.getState().add("z")).toBe(false);
    expect(useCameras.getState().error).toBe("Maximum of 3 cameras");
  });

  it("setLive cuts optimistically and rolls back on failure", async () => {
    useCameras.setState({ cameras: [cam("a", true, 0), cam("b", false, 1)], liveId: "a" });
    m.setLiveCamera.mockResolvedValue(undefined);
    await useCameras.getState().setLive("b");
    expect(useCameras.getState().liveId).toBe("b");
    expect(m.setLiveCamera).toHaveBeenCalledWith("b");

    m.setLiveCamera.mockRejectedValue("nope");
    await useCameras.getState().setLive("a");
    expect(useCameras.getState().liveId).toBe("b");
    expect(useCameras.getState().error).toBe("nope");
  });

  it("removing the live camera promotes the first remaining one", async () => {
    useCameras.setState({ cameras: [cam("a", true, 0), cam("b", false, 1)], liveId: "a" });
    m.removeCameraInput.mockResolvedValue(undefined);
    m.listCameraInputs.mockResolvedValue([cam("b", false, 0)]);
    m.setLiveCamera.mockResolvedValue(undefined);
    await useCameras.getState().remove("a");
    expect(m.removeCameraInput).toHaveBeenCalledWith("a");
    expect(m.setLiveCamera).toHaveBeenCalledWith("b");
    expect(useCameras.getState().liveId).toBe("b");
  });
});
