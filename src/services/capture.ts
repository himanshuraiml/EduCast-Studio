import type { DeviceInfo } from "../types";

export async function enumerateDevices(): Promise<{
  cameras: DeviceInfo[];
  microphones: DeviceInfo[];
}> {
  try {
    const probe = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    probe.getTracks().forEach((t) => t.stop());
  } catch (e) {
    console.warn("[EduCast] Camera/mic permission denied or unavailable:", e);
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return {
    cameras: devices
      .filter((d) => d.kind === "videoinput")
      .map((d) => ({ deviceId: d.deviceId, label: d.label || `Camera ${d.deviceId.slice(0, 6)}`, kind: d.kind })),
    microphones: devices
      .filter((d) => d.kind === "audioinput")
      .map((d) => ({ deviceId: d.deviceId, label: d.label || `Mic ${d.deviceId.slice(0, 6)}`, kind: d.kind })),
  };
}

export async function getCameraStream(deviceId: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } },
    audio: false,
  });
}

export async function getMicStream(deviceId: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true },
    video: false,
  });
}

export async function getScreenStream(): Promise<MediaStream> {
  // macOS WKWebView rejects getDisplayMedia when audio constraints are set;
  // system audio is captured separately via mic stream if needed.
  return navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: "monitor", width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    audio: false,
  });
}

export async function getWindowStream(): Promise<MediaStream> {
  return navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: "window", width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    audio: false,
  });
}

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}

export function mergeAudioStreams(streams: MediaStream[]): MediaStream {
  const ctx = new AudioContext();
  const dest = ctx.createMediaStreamDestination();
  streams.forEach((s) => {
    if (s.getAudioTracks().length > 0) {
      ctx.createMediaStreamSource(s).connect(dest);
    }
  });
  return dest.stream;
}
