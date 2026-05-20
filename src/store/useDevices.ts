import { create } from "zustand";
import type { DeviceInfo, CameraSource } from "../types";

interface DevicesStore {
  cameras: DeviceInfo[];
  microphones: DeviceInfo[];
  selectedCameraId: string | null;
  selectedMicId: string | null;
  cameraSources: CameraSource[];
  activeCameraSourceId: string | null;
  screenStream: MediaStream | null;
  cameraStream: MediaStream | null;
  micStream: MediaStream | null;
  setCameras: (cameras: DeviceInfo[]) => void;
  setMicrophones: (mics: DeviceInfo[]) => void;
  setSelectedCamera: (id: string | null) => void;
  setSelectedMic: (id: string | null) => void;
  setScreenStream: (stream: MediaStream | null) => void;
  setCameraStream: (stream: MediaStream | null) => void;
  setMicStream: (stream: MediaStream | null) => void;
  addCameraSource: (source: CameraSource) => void;
  removeCameraSource: (deviceId: string) => void;
  setActiveCameraSourceId: (id: string | null) => void;
}

export const useDevices = create<DevicesStore>((set) => ({
  cameras: [],
  microphones: [],
  selectedCameraId: null,
  selectedMicId: null,
  cameraSources: [],
  activeCameraSourceId: null,
  screenStream: null,
  cameraStream: null,
  micStream: null,
  setCameras: (cameras) => set({ cameras }),
  setMicrophones: (microphones) => set({ microphones }),
  setSelectedCamera: (selectedCameraId) => set({ selectedCameraId }),
  setSelectedMic: (selectedMicId) => set({ selectedMicId }),
  setScreenStream: (screenStream) => set({ screenStream }),
  setCameraStream: (cameraStream) => set({ cameraStream }),
  setMicStream: (micStream) => set({ micStream }),
  addCameraSource: (source) =>
    set((s) => ({
      cameraSources: [...s.cameraSources, source],
      // Auto-select first camera added as the active one
      activeCameraSourceId: s.activeCameraSourceId ?? source.deviceId,
    })),
  removeCameraSource: (deviceId) =>
    set((s) => {
      const next = s.cameraSources.filter((c) => c.deviceId !== deviceId);
      const nextActiveId =
        s.activeCameraSourceId === deviceId
          ? (next[0]?.deviceId ?? null)
          : s.activeCameraSourceId;
      return { cameraSources: next, activeCameraSourceId: nextActiveId };
    }),
  setActiveCameraSourceId: (activeCameraSourceId) => set({ activeCameraSourceId }),
}));
