import { create } from "zustand";
import type { SlideMarker } from "../types";

interface SlidesStore {
  slideMarkers: SlideMarker[];
  activeSlideIndex: number;
  addSlideMarker: (timestamp: number, slideIndex: number, title?: string, endMs?: number) => void;
  removeSlideMarker: (id: string) => void;
  updateMarkerTime: (id: string, timestamp: number) => void;
  updateMarkerEndTime: (id: string, endMs: number) => void;
  updateMarkerBounds: (id: string, timestamp: number, endMs: number) => void;
  updateMarkerTitle: (id: string, title: string) => void;
  setActiveSlideIndex: (idx: number) => void;
  clearMarkers: () => void;
}

const DEFAULT_BLOCK_DURATION = 12500; // ms — default slide block duration

export const useSlidesStore = create<SlidesStore>((set) => ({
  slideMarkers: [],
  activeSlideIndex: 1,

  addSlideMarker: (timestamp, slideIndex, title, endMs) =>
    set((state) => {
      const id = crypto.randomUUID();
      const resolvedEnd = endMs ?? timestamp + DEFAULT_BLOCK_DURATION;
      const newMarker: SlideMarker = {
        id,
        slideIndex,
        timestamp,
        endMs: resolvedEnd,
        title: title || `Slide ${slideIndex}`,
      };
      return {
        slideMarkers: [...state.slideMarkers, newMarker].sort((a, b) => a.timestamp - b.timestamp),
      };
    }),

  removeSlideMarker: (id) =>
    set((state) => ({
      slideMarkers: state.slideMarkers.filter((m) => m.id !== id),
    })),

  updateMarkerTime: (id, timestamp) =>
    set((state) => ({
      slideMarkers: state.slideMarkers
        .map((m) => {
          if (m.id !== id) return m;
          const width = m.endMs - m.timestamp;
          return { ...m, timestamp, endMs: timestamp + width };
        })
        .sort((a, b) => a.timestamp - b.timestamp),
    })),

  updateMarkerEndTime: (id, endMs) =>
    set((state) => ({
      slideMarkers: state.slideMarkers.map((m) =>
        m.id === id ? { ...m, endMs } : m
      ),
    })),

  updateMarkerBounds: (id, timestamp, endMs) =>
    set((state) => ({
      slideMarkers: state.slideMarkers
        .map((m) => (m.id === id ? { ...m, timestamp, endMs } : m))
        .sort((a, b) => a.timestamp - b.timestamp),
    })),

  updateMarkerTitle: (id, title) =>
    set((state) => ({
      slideMarkers: state.slideMarkers.map((m) => (m.id === id ? { ...m, title } : m)),
    })),

  setActiveSlideIndex: (activeSlideIndex) => set({ activeSlideIndex }),

  clearMarkers: () => set({ slideMarkers: [], activeSlideIndex: 1 }),
}));
