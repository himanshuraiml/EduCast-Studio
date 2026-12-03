import { create } from "zustand";
import type { OverlayItem } from "../types";

interface OverlaysStore {
  overlays: OverlayItem[];
  selectedOverlayId: string | null;
  addOverlay: (overlay: Omit<OverlayItem, "id">) => void;
  removeOverlay: (id: string) => void;
  updateOverlayTime: (id: string, startMs: number, endMs: number) => void;
  updateOverlayPosition: (id: string, pos: { x: number; y: number; w: number; h: number }) => void;
  setSelectedOverlayId: (id: string | null) => void;
}

export const useOverlaysStore = create<OverlaysStore>((set) => ({
  overlays: [],
  selectedOverlayId: null,

  addOverlay: (overlay) =>
    set((state) => ({
      overlays: [
        ...state.overlays,
        { ...overlay, id: crypto.randomUUID() },
      ],
    })),

  removeOverlay: (id) =>
    set((state) => ({
      overlays: state.overlays.filter((o) => o.id !== id),
      selectedOverlayId: state.selectedOverlayId === id ? null : state.selectedOverlayId,
    })),

  updateOverlayTime: (id, startMs, endMs) =>
    set((state) => ({
      overlays: state.overlays.map((o) =>
        o.id === id ? { ...o, startMs, endMs } : o
      ),
    })),

  updateOverlayPosition: (id, pos) =>
    set((state) => ({
      overlays: state.overlays.map((o) =>
        o.id === id ? { ...o, ...pos } : o
      ),
    })),

  setSelectedOverlayId: (selectedOverlayId) => set({ selectedOverlayId }),
}));
