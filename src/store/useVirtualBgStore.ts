import { create } from "zustand";

export type VBType = "none" | "blur" | "preset" | "color" | "custom";
export type BlurAmount = 8 | 18 | 30;

export interface VBPreset {
  id: string;
  label: string;
  colors: [string, string]; // diagonal gradient
}

export const PRESET_BG: VBPreset[] = [
  { id: "studio",  label: "Studio",  colors: ["#1a1a2e", "#0f3460"] },
  { id: "ocean",   label: "Ocean",   colors: ["#0f2027", "#2c5364"] },
  { id: "forest",  label: "Forest",  colors: ["#134e5e", "#71b280"] },
  { id: "sunset",  label: "Sunset",  colors: ["#f093fb", "#f5576c"] },
  { id: "indigo",  label: "Indigo",  colors: ["#667eea", "#764ba2"] },
  { id: "amber",   label: "Amber",   colors: ["#f7971e", "#ffd200"] },
  { id: "space",   label: "Space",   colors: ["#0c0c1d", "#1a1a4e"] },
  { id: "rose",    label: "Rose",    colors: ["#f8b4d9", "#c084fc"] },
  { id: "mint",    label: "Mint",    colors: ["#a8edea", "#fed6e3"] },
  { id: "carbon",  label: "Carbon",  colors: ["#111111", "#333333"] },
];

export const SOLID_COLORS = [
  "#000000", "#1a1a1a", "#ffffff",
  "#002b36", "#1e3a5f", "#1a2e1a",
];

interface VirtualBgStore {
  type: VBType;
  blurAmount: BlurAmount;
  bgColor: string;
  presetId: string;
  customImageSrc: string | null;

  setType: (t: VBType) => void;
  setBlurAmount: (a: BlurAmount) => void;
  setBgColor: (c: string) => void;
  setPresetId: (id: string) => void;
  setCustomImageSrc: (src: string | null) => void;
}

export const useVirtualBgStore = create<VirtualBgStore>((set) => ({
  type: "none",
  blurAmount: 18,
  bgColor: "#1a1a1a",
  presetId: "studio",
  customImageSrc: null,

  setType:          (type)           => set({ type }),
  setBlurAmount:    (blurAmount)     => set({ blurAmount }),
  setBgColor:       (bgColor)        => set({ bgColor }),
  setPresetId:      (presetId)       => set({ presetId }),
  setCustomImageSrc:(customImageSrc) => set({ customImageSrc }),
}));
