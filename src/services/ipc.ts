import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

// Check if running inside Tauri environment
const isTauri = () => {
  return typeof window !== "undefined" && (window as any).__TAURI_INTERNALS__ !== undefined;
};

// Global registry for mock listeners when running in web browser preview mode
const mockListeners: Record<string, Array<(payload: any) => void>> = {};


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

    case "start_recording":
    case "pause_recording":
    case "resume_recording":
    case "stop_recording":
    case "save_recording_chunk":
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
