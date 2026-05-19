import { ipcInvoke, ipcListen } from "./ipc";
import type { UnlistenFn } from "@tauri-apps/api/event";
import ysFixWebmDuration from "fix-webm-duration";

let mediaRecorder: MediaRecorder | null = null;
let chunks: Blob[] = [];
let lastBlob: Blob | null = null;

export function getLastRecordingBlob(): Blob | null {
  return lastBlob;
}
let autoSaveTimer: ReturnType<typeof setInterval> | null = null;
let startTime = 0;
let elapsedOnPause = 0;
let onElapsedCallback: ((ms: number) => void) | null = null;
let elapsedTimer: ReturnType<typeof setInterval> | null = null;
let unlistenCrash: UnlistenFn | null = null;

export interface RecordingCallbacks {
  onElapsed: (ms: number) => void;
  onChunk?: (blob: Blob) => void;
  onCrashRecovery?: (sessionId: string) => void;
}

export async function startRecording(
  compositeStream: MediaStream,
  sessionId: string,
  callbacks: RecordingCallbacks
): Promise<void> {
  chunks = [];
  startTime = performance.now();
  elapsedOnPause = 0;
  onElapsedCallback = callbacks.onElapsed;

  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
    ? "video/webm;codecs=vp9,opus"
    : MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
    ? "video/webm;codecs=vp8,opus"
    : "video/webm";

  mediaRecorder = new MediaRecorder(compositeStream, {
    mimeType,
    videoBitsPerSecond: 8_000_000,
  });

  mediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) {
      chunks.push(e.data);
      callbacks.onChunk?.(e.data);
    }
  };

  mediaRecorder.start(1000); // 1 s timeslices

  elapsedTimer = setInterval(() => {
    const ms = elapsedOnPause + (performance.now() - startTime);
    onElapsedCallback?.(ms);
  }, 200);

  // Auto-save every 60 s (resilient — backend may not implement handler)
  autoSaveTimer = setInterval(async () => {
    if (chunks.length === 0) return;
    const blob = new Blob(chunks, { type: mimeType });
    chunks = [];
    await saveChunk(blob, sessionId);
  }, 60_000);

  // Crash-recovery listener (ignore if IPC unavailable)
  try {
    unlistenCrash = await ipcListen<{ sessionId: string }>(
      "crash://autosave",
      (payload) => callbacks.onCrashRecovery?.(payload.sessionId)
    );
  } catch {
    // backend listener not registered — continue without crash recovery
  }

  // Notify backend (non-fatal if not implemented)
  await ipcInvoke("start_recording", { sessionId }).catch(() => null);
}

export async function pauseRecording(): Promise<void> {
  if (!mediaRecorder || mediaRecorder.state !== "recording") return;
  elapsedOnPause += performance.now() - startTime;
  clearInterval(elapsedTimer!);
  mediaRecorder.pause();
  await ipcInvoke("pause_recording").catch(() => null);
}

export async function resumeRecording(): Promise<void> {
  if (!mediaRecorder || mediaRecorder.state !== "paused") return;
  startTime = performance.now();
  mediaRecorder.resume();
  elapsedTimer = setInterval(() => {
    const ms = elapsedOnPause + (performance.now() - startTime);
    onElapsedCallback?.(ms);
  }, 200);
  await ipcInvoke("resume_recording").catch(() => null);
}

export async function stopRecording(sessionId: string): Promise<Blob> {
  clearInterval(autoSaveTimer!);
  clearInterval(elapsedTimer!);
  unlistenCrash?.();
  const finalDuration = getElapsedMs();
  elapsedOnPause = 0;

  return new Promise((resolve) => {
    if (!mediaRecorder) return resolve(new Blob());
    mediaRecorder.onstop = async () => {
      const mimeType = mediaRecorder?.mimeType ?? "video/webm";
      const rawBlob = new Blob(chunks, { type: mimeType });
      chunks = [];

      // Inject EBML duration metadata so players and files have valid seek/length values
      ysFixWebmDuration(rawBlob, finalDuration, async (fixedBlob) => {
        lastBlob = fixedBlob;
        await ipcInvoke("stop_recording", { sessionId }).catch(() => null);
        resolve(fixedBlob);
      });
    };
    if (mediaRecorder.state !== "inactive") mediaRecorder.stop();
    else resolve(new Blob());
  });
}

async function saveChunk(blob: Blob, sessionId: string): Promise<void> {
  const buffer = await blob.arrayBuffer();
  const bytes = Array.from(new Uint8Array(buffer));
  await ipcInvoke("save_recording_chunk", { sessionId, chunk: bytes }).catch(console.warn);
}

export function getElapsedMs(): number {
  return elapsedOnPause + (mediaRecorder?.state === "recording" ? performance.now() - startTime : 0);
}
