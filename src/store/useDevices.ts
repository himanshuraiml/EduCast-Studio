import { create } from "zustand";
import type { DeviceInfo } from "../types";

/**
 * Browser (MediaDevices) device state. Native cameras live in useCameras and
 * native audio inputs in useAudioMixer.
 */
interface DevicesStore {
  cameras: DeviceInfo[];
  microphones: DeviceInfo[];
  selectedCameraId: string | null;
  selectedMicId: string | null;
  screenStream: MediaStream | null;
  micStream: MediaStream | null;
  setCameras: (cameras: DeviceInfo[]) => void;
  setMicrophones: (mics: DeviceInfo[]) => void;
  setSelectedCamera: (id: string | null) => void;
  setSelectedMic: (id: string | null) => void;
  setScreenStream: (stream: MediaStream | null) => void;
  setMicStream: (stream: MediaStream | null) => void;
}

export const useDevices = create<DevicesStore>((set) => ({
  cameras: [],
  microphones: [],
  selectedCameraId: null,
  selectedMicId: null,
  screenStream: null,
  micStream: null,
  setCameras: (cameras) => set({ cameras }),
  setMicrophones: (microphones) => set({ microphones }),
  setSelectedCamera: (selectedCameraId) => set({ selectedCameraId }),
  setSelectedMic: (selectedMicId) => set({ selectedMicId }),
  setScreenStream: (screenStream) => set({ screenStream }),
  setMicStream: (micStream) => set({ micStream }),
}));
