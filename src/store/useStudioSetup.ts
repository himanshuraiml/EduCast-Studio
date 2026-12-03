import { create } from "zustand";

export interface ChromaKeyConfig {
  enabled: boolean;
  similarity: number; // 0..1000, libobs chroma_key_filter default range
  smoothness: number; // 0..1000
}

export interface ColorGradeConfig {
  enabled: boolean;
  brightness: number; // -1..1
  contrast: number; // -1..1
  saturation: number; // -1..1
  lutPath: string | null; // user-provided .cube file path
}

export interface StudioSetupStore {
  inSetup: boolean;
  step: number;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  systemAudioDuck: boolean;
  soundCheckStatus: "untested" | "testing" | "passed";
  selectedScreenLabel: string;
  selectedTargetId: string;
  selectedTargetKind: "display" | "window";
  selectedMicUid: string | null; // null = system default
  chromaKey: ChromaKeyConfig;
  colorGrade: ColorGradeConfig;
  setInSetup: (inSetup: boolean) => void;
  setStep: (step: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  setNoiseSuppression: (v: boolean) => void;
  setEchoCancellation: (v: boolean) => void;
  setSystemAudioDuck: (v: boolean) => void;
  setSoundCheckStatus: (status: "untested" | "testing" | "passed") => void;
  setSelectedScreenLabel: (label: string) => void;
  setSelectedTarget: (kind: "display" | "window", id: string, label: string) => void;
  setSelectedMicUid: (uid: string | null) => void;
  setChromaKey: (cfg: Partial<ChromaKeyConfig>) => void;
  setColorGrade: (cfg: Partial<ColorGradeConfig>) => void;
  completeSetup: () => void;
  skipSetup: () => void;
  openSetup: (step?: number) => void;
}

export const useStudioSetup = create<StudioSetupStore>((set) => ({
  inSetup: true,
  step: 0,
  noiseSuppression: true,
  echoCancellation: false, // Off by default as per Phase 7 spec: external mics degrade with echo cancellation
  systemAudioDuck: true,
  soundCheckStatus: "untested",
  selectedScreenLabel: "Main Display (Primary)",
  selectedTargetId: "0",
  selectedTargetKind: "display",
  selectedMicUid: null,
  // Mutually exclusive with virtual background (JS segmentation) — the UI is
  // responsible for turning one off when the other turns on.
  chromaKey: { enabled: false, similarity: 400, smoothness: 80 },
  colorGrade: { enabled: false, brightness: 0, contrast: 0, saturation: 0, lutPath: null },

  setInSetup: (inSetup) => set({ inSetup }),
  setStep: (step) => set({ step: Math.max(0, Math.min(step, 3)) }),
  nextStep: () =>
    set((s) => {
      if (s.step >= 3) {
        return { inSetup: false };
      }
      return { step: s.step + 1 };
    }),
  prevStep: () => set((s) => ({ step: Math.max(0, s.step - 1) })),
  setNoiseSuppression: (noiseSuppression) => set({ noiseSuppression }),
  setEchoCancellation: (echoCancellation) => set({ echoCancellation }),
  setSystemAudioDuck: (systemAudioDuck) => set({ systemAudioDuck }),
  setSoundCheckStatus: (soundCheckStatus) => set({ soundCheckStatus }),
  setSelectedScreenLabel: (selectedScreenLabel) => set({ selectedScreenLabel }),
  setSelectedTarget: (selectedTargetKind, selectedTargetId, selectedScreenLabel) =>
    set({ selectedTargetKind, selectedTargetId, selectedScreenLabel }),
  setSelectedMicUid: (selectedMicUid) => set({ selectedMicUid }),
  setChromaKey: (cfg) => set((s) => ({ chromaKey: { ...s.chromaKey, ...cfg } })),
  setColorGrade: (cfg) => set((s) => ({ colorGrade: { ...s.colorGrade, ...cfg } })),
  completeSetup: () => set({ inSetup: false, soundCheckStatus: "passed" }),
  skipSetup: () => set({ inSetup: false }),
  openSetup: (step = 0) => set({ inSetup: true, step }),
}));

