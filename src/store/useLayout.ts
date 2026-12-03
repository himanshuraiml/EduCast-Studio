import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { LayoutId, LayoutBlock, SpatialBlock, SceneItem, Rect } from "../types";
import { useRecording } from "./useRecording";
import { applySceneLayout, setCameraShape, setScreenFitMode as setNativeScreenFitMode } from "../services/nativeDevices";

export type SpeakerShape = "circle" | "square" | "rect";
export type SpeakerPosition = "bottom-right" | "bottom-left" | "top-right" | "top-left";

export function getPresetItems(
  layoutId: LayoutId,
  zoomFactor = 1.0,
  speakerShape: SpeakerShape = "circle",
  speakerPosition: SpeakerPosition = "bottom-right"
): SceneItem[] {
  const z = Math.max(1.0, zoomFactor);
  const zoomCrop = (1 - 1 / z) / 2;
  const screenSrc: Rect = {
    x: zoomCrop,
    y: zoomCrop,
    w: 1 / z,
    h: 1 / z,
  };
  const cameraSrc: Rect = { x: 0, y: 0, w: 1, h: 1 };

  switch (layoutId) {
    case 1: { // Picture-in-Picture: screen fullscreen, camera PiP with customizable shape & position
      const isSquareOrCircle = speakerShape === "circle" || speakerShape === "square";
      const h = 0.26;
      // Square in physical canvas pixels (1920x1080) -> w = h * (1080 / 1920) = h * (9 / 16)
      const w = isSquareOrCircle ? h * (9 / 16) : 0.26;
      const marginX = 0.03;
      const marginY = 0.04;

      let x: number;
      let y: number;

      switch (speakerPosition) {
        case "top-left":
          x = marginX;
          y = marginY;
          break;
        case "top-right":
          x = 1 - marginX - w;
          y = marginY;
          break;
        case "bottom-left":
          x = marginX;
          y = 1 - marginY - h;
          break;
        case "bottom-right":
        default:
          x = 1 - marginX - w;
          y = 1 - marginY - h;
          break;
      }

      const camSrc: Rect = isSquareOrCircle
        ? { x: 0.21875, y: 0, w: 0.5625, h: 1 }
        : cameraSrc;

      return [
        { source: "screen", srcRect: screenSrc, dstRect: { x: 0, y: 0, w: 1, h: 1 } },
        { source: "camera", srcRect: camSrc, dstRect: { x, y, w, h } },
      ];
    }
    case 2: // Side-by-Side: 50/50 split
      return [
        { source: "screen", srcRect: screenSrc, dstRect: { x: 0, y: 0, w: 0.5, h: 1 } },
        { source: "camera", srcRect: cameraSrc, dstRect: { x: 0.5, y: 0, w: 0.5, h: 1 } },
      ];
    case 3: // Spotlight: camera enlarged, screen thumbnail
      return [
        { source: "screen", srcRect: screenSrc, dstRect: { x: 0.72, y: 0.02, w: 0.26, h: 0.2 } },
        { source: "camera", srcRect: cameraSrc, dstRect: { x: 0.15, y: 0, w: 0.7, h: 1 } },
      ];
    case 4: // Slides Only
      return [
        { source: "screen", srcRect: screenSrc, dstRect: { x: 0, y: 0, w: 1, h: 1 } },
      ];
    case 5: // Webcam Only
      return [
        { source: "camera", srcRect: cameraSrc, dstRect: { x: 0, y: 0, w: 1, h: 1 } },
      ];
    case 6: // Whiteboard: canvas blank, camera PiP bottom-left
      return [
        { source: "camera", srcRect: cameraSrc, dstRect: { x: 0.02, y: 0.70, w: 0.24, h: 0.28 } },
      ];
    default:
      return [
        { source: "screen", srcRect: screenSrc, dstRect: { x: 0, y: 0, w: 1, h: 1 } },
      ];
  }
}

export interface ZoomBlock {
  id: string;
  startMs: number;
  endMs: number;
  label?: string;
}

/**
 * Derives timeline-displayable "zoom block" entries from the real
 * `SpatialBlock` list, rather than a parallel store. A zoom block is any
 * `SpatialBlock` whose screen `SceneItem.srcRect` represents a punch-in
 * (`w < 1` or `h < 1` of the full 0..1 extent) — i.e. the screen source is
 * cropped in, which is what "zoomed" means in this data model since zoom
 * lives embedded in `srcRect`, not as a separate timed property.
 *
 * Previously the recording workspace passed no `zoomBlocks` to `<Timeline>`
 * at all (defaulting to empty), and `ReviewWorkspace` synthesized a single
 * fake block from `zoomLevel` and a fixed window around `currentTime` — both
 * were disconnected from the actual spatial data (audit item 5).
 */
export function deriveZoomBlocks(blocks: SpatialBlock[]): ZoomBlock[] {
  return blocks
    .filter((b) => {
      const screenItem = b.items.find((i) => i.source === "screen");
      return !!screenItem && (screenItem.srcRect.w < 1 || screenItem.srcRect.h < 1);
    })
    .map((b) => {
      const screenItem = b.items.find((i) => i.source === "screen")!;
      const zoomFactor = 1 / Math.max(0.0001, Math.min(screenItem.srcRect.w, screenItem.srcRect.h));
      return {
        id: b.id,
        startMs: b.startMs,
        endMs: b.endMs,
        label: `Zoom ${zoomFactor.toFixed(1)}×`,
      };
    });
}

interface LayoutStore {
  activeLayout: LayoutId;
  zoomLevel: number;
  speakerShape: SpeakerShape;
  speakerPosition: SpeakerPosition;
  screenFitMode: "fill" | "fit";
  spatialBlocks: SpatialBlock[];
  layoutBlocks: LayoutBlock[]; // compatibility accessor
  setLayout: (id: LayoutId, explicitTimeMs?: number) => void;
  setLayoutFromPlayhead: (id: LayoutId) => void;
  setZoom: (zoom: number) => void;
  setSpeakerShape: (shape: SpeakerShape) => void;
  setSpeakerPosition: (position: SpeakerPosition) => void;
  setScreenFitMode: (mode: "fill" | "fit") => void;
  addSpatialBlock: (block: Omit<SpatialBlock, "id">) => void;
  updateSpatialBlockTime: (id: string, startMs: number, endMs: number) => void;
  removeSpatialBlock: (id: string) => void;
  resetSession: () => void;
  // Compatibility methods
  addLayoutBlock: (block: Omit<LayoutBlock, "id">) => void;
  updateLayoutBlockTime: (id: string, startMs: number, endMs: number) => void;
  updateLayoutBlockLayoutId: (id: string, layoutId: LayoutId) => void;
  removeLayoutBlock: (id: string) => void;
}

export const useLayout = create<LayoutStore>()(
  persist(
    (set, get) => ({
      activeLayout: 1,
      zoomLevel: 1.0,
      speakerShape: "circle",
      speakerPosition: "bottom-right",
      screenFitMode: "fill",
      spatialBlocks: [],
      layoutBlocks: [],

      setScreenFitMode: (mode) => {
        set({ screenFitMode: mode });
        setNativeScreenFitMode(mode).catch(() => {});
      },

      setLayout: (id, explicitTimeMs) => {
        const state = get();
        const recordingState = useRecording.getState().state;
        const elapsedMs = explicitTimeMs ?? useRecording.getState().elapsedMs;

        // Reset zoom to 1.0 when selecting layout preset so slides are never stuck cropped
        const zoomLevel = 1.0;
        const items = getPresetItems(id, zoomLevel, state.speakerShape, state.speakerPosition);
        applySceneLayout(items).catch(() => {});

        let spatialBlocks = [...state.spatialBlocks];
        if (recordingState === "recording") {
          // Close last block at elapsedMs
          if (spatialBlocks.length > 0) {
            const last = spatialBlocks[spatialBlocks.length - 1];
            if (last.endMs > elapsedMs || last.endMs === last.startMs) {
              last.endMs = Math.max(last.startMs, elapsedMs);
            }
          }
          // Append new spatial block
          spatialBlocks.push({
            id: crypto.randomUUID(),
            startMs: elapsedMs,
            endMs: elapsedMs,
            items,
            layoutId: id,
          });
        }

        const layoutBlocks = spatialBlocks.map((b) => ({
          id: b.id,
          layoutId: b.layoutId ?? id,
          startMs: b.startMs,
          endMs: b.endMs,
        }));

        set({ activeLayout: id, zoomLevel, spatialBlocks, layoutBlocks });
      },

      setLayoutFromPlayhead: (id) => {
        const state = get();
        const items = getPresetItems(id, state.zoomLevel, state.speakerShape, state.speakerPosition);
        applySceneLayout(items).catch(() => {});
        set({ activeLayout: id });
      },

      setZoom: (zoom) => {
        const zoomLevel = Math.max(1.0, Math.min(3.0, zoom));
        const items = getPresetItems(get().activeLayout, zoomLevel, get().speakerShape, get().speakerPosition);
        applySceneLayout(items).catch(() => {});
        set({ zoomLevel });
      },

      setSpeakerShape: (shape: SpeakerShape) => {
        const state = get();
        set({ speakerShape: shape });
        setCameraShape(shape).catch(() => {});
        const items = getPresetItems(state.activeLayout, state.zoomLevel, shape, state.speakerPosition);
        applySceneLayout(items).catch(() => {});
      },

      setSpeakerPosition: (position: SpeakerPosition) => {
        const state = get();
        set({ speakerPosition: position });
        const items = getPresetItems(state.activeLayout, state.zoomLevel, state.speakerShape, position);
        applySceneLayout(items).catch(() => {});
      },

      addSpatialBlock: (block) =>
        set((state) => {
          const newBlock: SpatialBlock = { ...block, id: crypto.randomUUID() };
          const spatialBlocks = [...state.spatialBlocks, newBlock];
          return {
            spatialBlocks,
            layoutBlocks: spatialBlocks.map((b) => ({
              id: b.id,
              layoutId: b.layoutId ?? 1,
              startMs: b.startMs,
              endMs: b.endMs,
            })),
          };
        }),

      updateSpatialBlockTime: (id, startMs, endMs) =>
        set((state) => {
          const spatialBlocks = state.spatialBlocks.map((b) =>
            b.id === id ? { ...b, startMs, endMs } : b
          );
          return {
            spatialBlocks,
            layoutBlocks: spatialBlocks.map((b) => ({
              id: b.id,
              layoutId: b.layoutId ?? 1,
              startMs: b.startMs,
              endMs: b.endMs,
            })),
          };
        }),

      removeSpatialBlock: (id) =>
        set((state) => {
          const spatialBlocks = state.spatialBlocks.filter((b) => b.id !== id);
          return {
            spatialBlocks,
            layoutBlocks: spatialBlocks.map((b) => ({
              id: b.id,
              layoutId: b.layoutId ?? 1,
              startMs: b.startMs,
              endMs: b.endMs,
            })),
          };
        }),

      resetSession: () => set({ spatialBlocks: [], layoutBlocks: [] }),

      // Backward compatibility wrappers
      addLayoutBlock: (block) => {
        const items = getPresetItems(block.layoutId, 1.0);
        get().addSpatialBlock({
          startMs: block.startMs,
          endMs: block.endMs,
          items,
          layoutId: block.layoutId,
        });
      },

      updateLayoutBlockTime: (id, startMs, endMs) => {
        get().updateSpatialBlockTime(id, startMs, endMs);
      },

      updateLayoutBlockLayoutId: (id, layoutId) =>
        set((state) => {
          const items = getPresetItems(layoutId, state.zoomLevel);
          const spatialBlocks = state.spatialBlocks.map((b) =>
            b.id === id ? { ...b, layoutId, items } : b
          );
          return {
            spatialBlocks,
            layoutBlocks: spatialBlocks.map((b) => ({
              id: b.id,
              layoutId: b.layoutId ?? 1,
              startMs: b.startMs,
              endMs: b.endMs,
            })),
          };
        }),

      removeLayoutBlock: (id) => {
        get().removeSpatialBlock(id);
      },
    }),
    {
      name: "educast-spatial-layout",
      version: 4,
      partialize: (state) => ({
        activeLayout: state.activeLayout,
      }),
    }
  )
);
