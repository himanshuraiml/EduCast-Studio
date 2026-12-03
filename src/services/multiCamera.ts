import { ipcInvoke } from "./ipc";
import type { CameraInputInfo } from "../types";

/**
 * Thin IPC wrappers over the native multi-camera commands. The libobs scene
 * holds one source per camera; exactly one is "live" (composited into the
 * program) while every camera is isolated-recorded as its own raw file.
 */

export async function listCameraInputs(): Promise<CameraInputInfo[]> {
  return ipcInvoke<CameraInputInfo[]>("list_camera_inputs");
}

/** Idempotent. Rejects while recording or beyond the 3-camera cap. */
export async function addCameraInput(deviceUid: string): Promise<CameraInputInfo> {
  return ipcInvoke<CameraInputInfo>("add_camera_input", { deviceUid });
}

export async function removeCameraInput(deviceUid: string): Promise<void> {
  await ipcInvoke("remove_camera_input", { deviceUid });
}

/** Cuts the program to this camera (hot-switch, allowed while recording). */
export async function setLiveCamera(deviceUid: string): Promise<void> {
  await ipcInvoke("set_live_camera", { deviceUid });
}
