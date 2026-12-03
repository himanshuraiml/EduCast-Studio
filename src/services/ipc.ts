import { invoke } from "@tauri-apps/api/core";
import { listen, emit, emitTo, type UnlistenFn } from "@tauri-apps/api/event";

// Check if running inside Tauri environment
export const isTauri = () => {
  return typeof window !== "undefined" && (window as any).__TAURI_INTERNALS__ !== undefined;
};

// Global registry for mock listeners when running in web browser preview mode
const mockListeners: Record<string, Array<(payload: any) => void>> = {};

// Browser-preview state for the audio mixer / multi-camera commands, so the
// UI behaves end-to-end outside Tauri (volumes, mutes, adds and cuts stick).
interface MockAudioInput {
  id: string;
  kind: "mic" | "system" | "app";
  label: string;
  device_uid: string | null;
  volume: number;
  muted: boolean;
  track: number | null;
}
const mockAudioInputs: MockAudioInput[] = [
  { id: "mic", kind: "mic", label: "Teacher Mic", device_uid: null, volume: 1, muted: false, track: 1 },
  { id: "system", kind: "system", label: "System Audio", device_uid: null, volume: 1, muted: false, track: 2 },
];
let mockAudioSeq = 0;
const mockCameraInputs: Array<{ id: string; label: string }> = [];
let mockLiveCamera: string | null = null;

function mockCameraList() {
  return mockCameraInputs.map((c, index) => ({ ...c, live: c.id === mockLiveCamera, index }));
}

export async function ipcInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauri()) {
    return invoke<T>(command, args);
  }

  // Handle mock invocations in standard web browser preview mode
  console.log(`[IPC Mock Invoke] Command: ${command}`, args);

  switch (command) {
    case "plugin:store|get": {
      const key = args?.key as string;
      const val = key ? localStorage.getItem(`educast_store_${key}`) : null;
      return Promise.resolve(val as unknown as T);
    }

    case "plugin:store|set": {
      const key = args?.key as string;
      const value = args?.value as string;
      if (key) {
        localStorage.setItem(`educast_store_${key}`, value);
      }
      return Promise.resolve(null as unknown as T);
    }

    case "plugin:store|save":
      return Promise.resolve(null as unknown as T);

    case "plugin:updater|check":
      return Promise.resolve(null as unknown as T);

    case "init_recording_engine":
    case "resize_stage":
    case "start_recording":
    case "pause_recording":
    case "resume_recording":
      return Promise.resolve(null as unknown as T);

    case "stop_recording":
      return Promise.resolve({
        session_id: "mock_session",
        session_dir: "/mock/recordings/mock_session",
        program_path: "/mock/recordings/mock_session/program.mp4",
        screen_raw_path: "/mock/recordings/mock_session/screen_raw.mp4",
        camera_raw_path: "/mock/recordings/mock_session/camera_raw.mp4",
        duration_ms: 10000,
        frame_count: 600,
        has_raw_sources: true,
        raw_capture_requested: true,
        path: "/mock/recordings/mock_session/program.mp4",
      } as unknown as T);

    case "get_storage_stats":
      return Promise.resolve({
        free_bytes: 142 * 1024 * 1024 * 1024,
        total_bytes: 512 * 1024 * 1024 * 1024,
        program_rate_bps: 6_480_000,
        raw_screen_rate_bps: 4_660_000,
        raw_camera_rate_bps: 2_660_000,
        estimated_hours_with_raw: 64.5,
        estimated_hours_program_only: 137.8,
      } as unknown as T);

    case "list_camera_devices":
    case "list_audio_devices":
      return Promise.resolve([] as unknown as T);

    case "set_camera_source":
    case "set_camera_visible":
    case "set_camera_shape":
    case "set_preview_visible":
    case "set_prompter_visible":
    case "set_prompter_text":
    case "apply_scene_layout":
    case "update_strokes":
    case "clear_strokes":
    case "set_spotlight":
    case "set_laser_pointer":
    case "set_media_overlay":
    case "set_banner_overlay":
      return Promise.resolve(null as unknown as T);

    case "get_mic_level":
      return Promise.resolve({ level: 0, db: -60 } as unknown as T);

    case "list_audio_inputs":
      return Promise.resolve(mockAudioInputs.map((i) => ({ ...i })) as unknown as T);

    case "add_audio_input": {
      const deviceUid = (args?.deviceUid as string | undefined) ?? null;
      const input: MockAudioInput = {
        id: `audio-${++mockAudioSeq}`,
        kind: (args?.kind as "mic" | "app") ?? "mic",
        label: (args?.label as string | undefined) ?? "Audio Input",
        device_uid: deviceUid,
        volume: 1,
        muted: false,
        track: mockAudioInputs.length,
      };
      mockAudioInputs.push(input);
      return Promise.resolve({ ...input } as unknown as T);
    }

    case "remove_audio_input": {
      const id = args?.id as string;
      if (id === "mic" || id === "system") return Promise.reject("Built-in inputs cannot be removed");
      const idx = mockAudioInputs.findIndex((i) => i.id === id);
      if (idx >= 0) mockAudioInputs.splice(idx, 1);
      return Promise.resolve(null as unknown as T);
    }

    case "set_audio_input_volume": {
      const input = mockAudioInputs.find((i) => i.id === args?.id);
      if (input) input.volume = Math.max(0, Math.min(1, args?.volume as number));
      return Promise.resolve(null as unknown as T);
    }

    case "set_audio_input_muted": {
      const input = mockAudioInputs.find((i) => i.id === args?.id);
      if (input) input.muted = !!args?.muted;
      return Promise.resolve(null as unknown as T);
    }

    case "get_audio_levels":
      // Muted inputs read silent so the browser preview never nags "speaking while muted".
      return Promise.resolve(
        mockAudioInputs.map((i) => {
          const level = i.muted ? 0 : (0.1 + Math.random() * 0.4) * i.volume;
          return { id: i.id, level, db: level > 0 ? 20 * Math.log10(level) : -60 };
        }) as unknown as T
      );

    case "list_camera_inputs":
      return Promise.resolve(mockCameraList() as unknown as T);

    case "add_camera_input": {
      const id = args?.deviceUid as string;
      if (!mockCameraInputs.some((c) => c.id === id)) {
        if (mockCameraInputs.length >= 3) return Promise.reject("Maximum of 3 cameras");
        mockCameraInputs.push({ id, label: `Camera ${mockCameraInputs.length + 1}` });
        if (!mockLiveCamera) mockLiveCamera = id;
      }
      return Promise.resolve(mockCameraList().find((c) => c.id === id) as unknown as T);
    }

    case "remove_camera_input": {
      const id = args?.deviceUid as string;
      const idx = mockCameraInputs.findIndex((c) => c.id === id);
      if (idx >= 0) mockCameraInputs.splice(idx, 1);
      if (mockLiveCamera === id) mockLiveCamera = mockCameraInputs[0]?.id ?? null;
      return Promise.resolve(null as unknown as T);
    }

    case "set_live_camera": {
      const id = args?.deviceUid as string;
      if (mockCameraInputs.some((c) => c.id === id)) mockLiveCamera = id;
      return Promise.resolve(null as unknown as T);
    }

    case "open_prompter_window":
    case "close_prompter_window":
      return Promise.resolve(null as unknown as T);

    // Sidecar not available in browser preview — throw so captionPipeline falls back to Web Speech API
    case "start_caption_sidecar":
      return Promise.reject(new Error("Whisper sidecar not available in browser preview"));

    case "stop_caption_sidecar":
      return Promise.resolve(null as unknown as T);

    case "detect_presentation_apps":
      return Promise.resolve([] as unknown as T);

    case "slide_next":
    case "slide_prev":
      return Promise.resolve(null as unknown as T);

    case "get_ppt_slides":
      // In browser preview mode return a mock slide list for testing
      return Promise.resolve(["Introduction", "System Architecture", "Real-time Demo", "Results", "Conclusion"] as unknown as T);

    default:
      console.warn(`[IPC Mock] Unknown command: ${command}`);
      return Promise.resolve(null as unknown as T);
  }
}

export async function ipcListen<T>(
  event: string,
  handler: (payload: T) => void
): Promise<UnlistenFn> {
  if (isTauri()) {
    return listen<T>(event, (e) => handler(e.payload));
  }

  // Register mock listener for browser environment
  if (!mockListeners[event]) {
    mockListeners[event] = [];
  }
  mockListeners[event].push(handler);

  const unlisten: UnlistenFn = () => {
    mockListeners[event] = (mockListeners[event] || []).filter((h) => h !== handler);
  };
  return Promise.resolve(unlisten);
}

/** Broadcast an event to every window (browser preview: local mock listeners only). */
export async function ipcEmit(event: string, payload?: unknown): Promise<void> {
  if (isTauri()) {
    await emit(event, payload);
    return;
  }
  (mockListeners[event] || []).slice().forEach((h) => h(payload));
}

/** Emit an event to one window/webview label (browser preview: local mock listeners). */
export async function ipcEmitTo(target: string, event: string, payload?: unknown): Promise<void> {
  if (isTauri()) {
    await emitTo(target, event, payload);
    return;
  }
  (mockListeners[event] || []).slice().forEach((h) => h(payload));
}
