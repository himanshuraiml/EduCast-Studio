import { useDevices } from "../store/useDevices";
import { getCameraStream, stopStream } from "./capture";
import type { CameraSource } from "../types";

/** Add an additional camera feed to the multi-camera compositor */
export async function addCameraSource(deviceId: string, label: string): Promise<CameraSource> {
  const stream = await getCameraStream(deviceId);
  const source: CameraSource = { deviceId, label, stream, active: true };
  useDevices.getState().addCameraSource(source);
  return source;
}

/** Cut the live preview to a specific camera angle */
export function switchCamera(deviceId: string): void {
  useDevices.getState().setActiveCameraSourceId(deviceId);
}

/** Remove a camera feed and stop its stream */
export function removeCameraSource(deviceId: string): void {
  const { cameraSources, removeCameraSource: removeFromStore } = useDevices.getState();
  const source = cameraSources.find((s) => s.deviceId === deviceId);
  if (source?.stream) stopStream(source.stream);
  removeFromStore(deviceId);
}

/** Build a composite canvas stream mixing multiple camera feeds into a grid layout */
export function buildMultiCamStream(
  sources: CameraSource[],
  width = 1280,
  height = 720,
  fps = 30
): { stream: MediaStream; stop: () => void } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  const videos = sources.map((src) => {
    const video = document.createElement("video");
    video.srcObject = src.stream!;
    video.muted = true;
    video.playsInline = true;
    video.play().catch(() => null);
    return video;
  });

  let animHandle = 0;

  function draw() {
    ctx.fillStyle = "#0f0f0f";
    ctx.fillRect(0, 0, width, height);

    const count = videos.length;
    if (count === 0) { animHandle = requestAnimationFrame(draw); return; }

    const cols = count <= 1 ? 1 : count <= 4 ? 2 : 3;
    const rows = Math.ceil(count / cols);
    const cellW = width / cols;
    const cellH = height / rows;

    videos.forEach((video, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      if (video.readyState >= 2) {
        ctx.drawImage(video, col * cellW, row * cellH, cellW, cellH);
      }
    });

    animHandle = requestAnimationFrame(draw);
  }

  draw();

  const stream = canvas.captureStream(fps);

  return {
    stream,
    stop: () => {
      cancelAnimationFrame(animHandle);
      videos.forEach((v) => { v.srcObject = null; });
    },
  };
}
