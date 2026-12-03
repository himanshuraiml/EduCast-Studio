import { ipcInvoke } from "./ipc";
import type { AudioInputInfo, AudioLevel } from "../types";

/**
 * Thin wrappers over the Phase 2 libobs device/camera commands
 * (src-tauri/src/commands/devices.rs). Additive, like nativeRecording.ts —
 * the browser-based device flow in services/capture.ts and useDevices.ts
 * stays untouched until Phase 3 cuts the main Recording screen over.
 */

export interface CameraDevice {
  name: string;
  unique_id: string;
}

export interface AudioDevice {
  name: string;
  is_input: boolean;
  is_output: boolean;
  is_default: boolean;
  uid: string | null;
}

export async function listCameraDevices(): Promise<CameraDevice[]> {
  return ipcInvoke<CameraDevice[]>("list_camera_devices");
}

export async function listAudioDevices(): Promise<AudioDevice[]> {
  return ipcInvoke<AudioDevice[]>("list_audio_devices");
}

/** Pass a camera's `unique_id` to composite it as a picture-in-picture over the screen, or `null` to remove it. */
export async function setCameraSource(deviceUid: string | null): Promise<void> {
  await ipcInvoke("set_camera_source", { deviceUid });
}

export async function setCameraVisible(visible: boolean): Promise<void> {
  await ipcInvoke("set_camera_visible", { visible });
}

export async function setCameraShape(shape: "circle" | "square" | "rect"): Promise<void> {
  await ipcInvoke("set_camera_shape", { shape });
}

export async function setPreviewVisible(visible: boolean): Promise<void> {
  await ipcInvoke("set_preview_visible", { visible });
}

/**
 * Shows/hides the native teleprompter overlay — a separate NSView layered
 * above the camera preview (so it's visible over the video, unlike a DOM
 * overlay) but never referenced by libobs' scene, so it's never part of the
 * recorded output.
 */
export async function setPrompterVisible(visible: boolean): Promise<void> {
  await ipcInvoke("set_prompter_visible", { visible });
}

export async function setPrompterText(text: string): Promise<void> {
  await ipcInvoke("set_prompter_text", { text });
}

export interface MicLevel {
  level: number;
  db: number;
}

/**
 * RMS loudness per `windowMs` window (dBFS, floor -100) of the first audio
 * track of the file at `path`, mono (src-tauri analyze_audio).
 */
export async function analyzeAudio(path: string, windowMs: number): Promise<number[]> {
  return ipcInvoke<number[]>("analyze_audio", { path, windowMs });
}

/**
 * Legacy single-mic meter. get_mic_level resets the peak on read, so it must
 * NOT be polled alongside get_audio_levels — the useAudioMixer store is the
 * only poller; nothing in the UI calls this any more.
 */
export async function getMicLevel(): Promise<MicLevel> {
  return ipcInvoke<MicLevel>("get_mic_level");
}

// ── Audio mixer inputs (src-tauri audio_inputs) ─────────────────────────────

export async function listAudioInputs(): Promise<AudioInputInfo[]> {
  return ipcInvoke<AudioInputInfo[]>("list_audio_inputs");
}

export async function addAudioInput(
  kind: "mic" | "app",
  deviceUid?: string | null,
  label?: string
): Promise<AudioInputInfo> {
  return ipcInvoke<AudioInputInfo>("add_audio_input", { kind, deviceUid, label });
}

export async function removeAudioInput(id: string): Promise<void> {
  await ipcInvoke("remove_audio_input", { id });
}

/** `volume` is a linear multiplier 0..1. */
export async function setAudioInputVolume(id: string, volume: number): Promise<void> {
  await ipcInvoke("set_audio_input_volume", { id, volume });
}

export async function setAudioInputMuted(id: string, muted: boolean): Promise<void> {
  await ipcInvoke("set_audio_input_muted", { id, muted });
}

/** Peak levels for every input since the last read (the peak is reset on read). */
export async function getAudioLevels(): Promise<AudioLevel[]> {
  return ipcInvoke<AudioLevel[]>("get_audio_levels");
}

// ── Teleprompter window ─────────────────────────────────────────────────────

export async function openPrompterWindow(): Promise<void> {
  await ipcInvoke("open_prompter_window");
}

export async function closePrompterWindow(): Promise<void> {
  await ipcInvoke("close_prompter_window");
}

export async function applySceneLayout(items: import("../types").SceneItem[]): Promise<void> {
  await ipcInvoke("apply_scene_layout", { items });
}

export async function updateNativeStrokes(strokes: import("../types").Stroke[]): Promise<void> {
  await ipcInvoke("update_strokes", { strokes });
}

export async function clearNativeStrokes(): Promise<void> {
  await ipcInvoke("clear_strokes");
}

/**
 * Dims the composited preview outside a feathered circle around (x, y),
 * normalised 0..1. Shares the native ink overlay, since the native camera
 * surface paints over any DOM-only spotlight effect. `active: false` clears
 * it — x/y are ignored in that case.
 */
export async function setNativeSpotlight(active: boolean, x = 0, y = 0): Promise<void> {
  await ipcInvoke("set_spotlight", { active, x, y });
}

/**
 * Shows/moves or hides the native presenter laser pointer dot over the presentation.
 * Coordinates are normalized 0..1.
 */
export async function setNativeLaser(active: boolean, x = 0, y = 0): Promise<void> {
  try {
    await ipcInvoke("set_laser_pointer", { active, x, y });
  } catch {}
}

export interface CaptureTarget {
  id: string;
  name: string;
  kind: "display" | "window";
  app_name?: string | null;
  is_presentation: boolean;
}

export async function listCaptureTargets(): Promise<CaptureTarget[]> {
  return ipcInvoke<CaptureTarget[]>("list_capture_targets");
}

export async function setScreenSource(kind: "display" | "window", targetId?: string): Promise<void> {
  await ipcInvoke("set_screen_source", { kind, targetId });
}

export async function setScreenFitMode(mode: "fill" | "fit"): Promise<void> {
  await ipcInvoke("set_screen_fit_mode", { mode });
}

/** Creates/updates/removes the branding logo image_source (audit item 4). */
export async function applyBrandingToScene(
  logoPath: string | null,
  anchor: string,
  opacity: number,
  scale: number
): Promise<void> {
  await ipcInvoke("set_branding", { logoPath, anchor, opacity, scale });
}

/** Live-applies RNNoise noise suppression to the mic source (audit items 6, 8). */
export async function setAudioDsp(noiseSuppression: boolean, echoCancellation: boolean): Promise<void> {
  await ipcInvoke("set_audio_dsp", { noiseSuppression, echoCancellation });
}

/** Live-applies/removes sidechain-compressor ducking of system audio under the mic (audit item 8). */
export async function setAudioDucking(enabled: boolean): Promise<void> {
  await ipcInvoke("set_audio_ducking", { enabled });
}

/** Live-applies/removes the "Voice Clarity" warm-studio EQ on the mic source. */
export async function setVoiceClarity(enabled: boolean): Promise<void> {
  await ipcInvoke("set_voice_clarity", { enabled });
}

/** "Camera Bokeh" backend stub — rejects when enabled; not implemented yet. */
export async function setCameraBokeh(enabled: boolean): Promise<void> {
  await ipcInvoke("set_camera_bokeh", { enabled });
}

/** "Eye Contact" backend stub — rejects when enabled; not implemented yet. */
export async function setEyeContact(enabled: boolean): Promise<void> {
  await ipcInvoke("set_eye_contact", { enabled });
}

/** Live-applies/removes chroma-key on the camera source (audit item 8). */
export async function setChromaKey(enabled: boolean, similarity: number, smoothness: number): Promise<void> {
  await ipcInvoke("set_chroma_key", { enabled, similarity, smoothness });
}

/** Live-applies/removes color grading (+ optional .cube LUT) on the camera source (audit item 8). */
export async function setColorGrade(
  enabled: boolean,
  brightness: number,
  contrast: number,
  saturation: number,
  lutPath: string | null
): Promise<void> {
  await ipcInvoke("set_color_grade", { enabled, brightness, contrast, saturation, lutPath });
}

/** Hot-swaps the mic to a resolved CoreAudio device UID, or `null` for the system default (audit item 7). */
export async function setAudioSource(deviceUid: string | null): Promise<void> {
  await ipcInvoke("set_audio_source", { deviceUid });
}

/** Controls live presentation slides (PowerPoint / Keynote). */
export async function sendSlideNext(appId = "auto"): Promise<void> {
  await ipcInvoke("slide_next", { appId });
}

export async function sendSlidePrev(appId = "auto"): Promise<void> {
  await ipcInvoke("slide_prev", { appId });
}

/** Creates/updates/removes the staged media asset image_source overlay in libobs. */
export async function setMediaOverlay(
  imagePath: string | null,
  anchor = "top-right",
  scale = 1.0
): Promise<void> {
  await ipcInvoke("set_media_overlay", { imagePath, anchor, scale });
}

/** Creates/updates/removes the broadcast banner image_source overlay in libobs. */
export async function setBannerOverlay(
  imagePath: string | null,
  anchor = "bottom-left",
  x?: number,
  y?: number,
  w?: number,
  h?: number
): Promise<void> {
  await ipcInvoke("set_banner_overlay", { imagePath, anchor, x, y, w, h });
}

export async function getLocalIp(): Promise<string> {
  try {
    return await ipcInvoke<string>("get_local_ip");
  } catch {
    return "localhost";
  }
}

export async function captureSlideFrame(targetId?: string): Promise<boolean> {
  try {
    return await ipcInvoke<boolean>("capture_slide_frame", { targetId });
  } catch {
    return false;
  }
}


