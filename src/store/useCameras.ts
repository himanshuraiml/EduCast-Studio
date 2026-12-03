import { create } from "zustand";
import {
  listCameraInputs,
  addCameraInput,
  removeCameraInput,
  setLiveCamera,
} from "../services/multiCamera";
import type { CameraInputInfo } from "../types";

/** Native camera inputs registered with the compositor; one is live. */
export const MAX_CAMERAS = 3;

interface CamerasState {
  cameras: CameraInputInfo[];
  liveId: string | null;
  error: string | null;
  refresh: () => Promise<void>;
  add: (uid: string) => Promise<boolean>;
  remove: (uid: string) => Promise<void>;
  setLive: (uid: string) => Promise<void>;
}

const errText = (e: unknown) => (typeof e === "string" ? e : (e as Error)?.message ?? "Camera error");

const fromList = (cameras: CameraInputInfo[]) => ({
  cameras,
  liveId: cameras.find((c) => c.live)?.id ?? null,
});

export const useCameras = create<CamerasState>((set, get) => ({
  cameras: [],
  liveId: null,
  error: null,

  refresh: async () => {
    try {
      const list = await listCameraInputs();
      set({ ...fromList(Array.isArray(list) ? list : []), error: null });
    } catch (e) {
      set({ error: errText(e) });
    }
  },

  add: async (uid) => {
    try {
      await addCameraInput(uid);
      await get().refresh();
      return true;
    } catch (e) {
      set({ error: errText(e) });
      return false;
    }
  },

  remove: async (uid) => {
    try {
      await removeCameraInput(uid);
      await get().refresh();
      const { cameras, liveId } = get();
      if (cameras.length > 0 && liveId === null) await get().setLive(cameras[0].id);
    } catch (e) {
      set({ error: errText(e) });
    }
  },

  setLive: async (uid) => {
    const prev = get().cameras;
    set({
      cameras: prev.map((c) => ({ ...c, live: c.id === uid })),
      liveId: uid,
    });
    try {
      await setLiveCamera(uid);
      set({ error: null });
    } catch (e) {
      set({ ...fromList(prev), error: errText(e) });
    }
  },
}));
