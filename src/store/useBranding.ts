import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { BrandingConfig } from "../types";

export const DEFAULT_BRANDING: BrandingConfig = {
  watermarkAnchor: "bottom-right",
  watermarkOpacity: 0.8,
  watermarkScale: 0.12,
  lowerThirdStyle: "minimal",
  lowerThirdVisible: false,
  lowerThirdText: "",
  lowerThirdSubtext: "",
};

interface BrandingStore {
  branding: BrandingConfig;
  setBranding: (cfg: Partial<BrandingConfig>) => void;
}

/**
 * Single source of truth for branding/watermark config. Previously this
 * lived as local useState inside RecordingWorkspace, which meant it never
 * reached the libobs scene or the export pipeline — see
 * doc/studio_architecture_plan.md Phase 3 audit item 4. Persisted so the
 * logo survives app restarts and export can read it without the recording
 * workspace being mounted.
 */
export const useBranding = create<BrandingStore>()(
  persist(
    (set) => ({
      branding: DEFAULT_BRANDING,
      setBranding: (cfg) => set((s) => ({ branding: { ...s.branding, ...cfg } })),
    }),
    { name: "educast-branding" }
  )
);
