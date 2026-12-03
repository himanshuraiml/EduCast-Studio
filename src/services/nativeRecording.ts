import { ipcInvoke } from "./ipc";
import type { StageRegion } from "../components/primitives";
import type { RecordingResult, StorageStats } from "../types";

export type { RecordingResult, StorageStats };

export async function initRecordingEngine(stageRegion: StageRegion): Promise<void> {
  await ipcInvoke("init_recording_engine", { stageRegion });
}

export async function resizeStage(stageRegion: StageRegion): Promise<void> {
  await ipcInvoke("resize_stage", { stageRegion });
}

export async function startNativeRecording(
  sessionId: string,
  outputDir = "",
  captureRaw = true,
  echoCancellation = false,
  noiseSuppression = true
): Promise<void> {
  await ipcInvoke("start_recording", {
    sessionId,
    outputDir,
    captureRaw,
    echoCancellation,
    noiseSuppression,
  });
}

export async function stopNativeRecording(): Promise<RecordingResult> {
  return ipcInvoke<RecordingResult>("stop_recording");
}

export async function pauseNativeRecording(): Promise<void> {
  await ipcInvoke("pause_recording");
}

export async function resumeNativeRecording(): Promise<void> {
  await ipcInvoke("resume_recording");
}

export async function getStorageStats(outputDir = ""): Promise<StorageStats> {
  return ipcInvoke<StorageStats>("get_storage_stats", { outputDir });
}

