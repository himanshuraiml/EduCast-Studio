import { useEffect } from "react";
import { ipcEmitTo, ipcListen } from "../services/ipc";
import { setPrompterText } from "../services/nativeDevices";
import { useCaptions } from "../store/useCaptions";
import { useSlidesStore } from "../store/useSlidesStore";
import { usePrompterWindow } from "../store/usePrompterWindow";
import type { TeleprompterConfig } from "../types";

export const PROMPTER_STATE_EVENT = "prompter://state";
export const PROMPTER_READY_EVENT = "prompter://ready";
export const PROMPTER_CLOSED_EVENT = "prompter://closed";

/** Partial state mirrored from the main window to the prompter window. */
export interface PrompterState {
  scriptText?: string;
  teleprompter?: TeleprompterConfig;
  activeSlideIndex?: number;
  targetSlideIndex?: number | null;
  jumpSignal?: number;
  lastSpeechAt?: number;
}

const PLACEHOLDER = "Your lecture script will display here. Click Edit in the Script tab to enter notes.";

function fullState(): PrompterState {
  const c = useCaptions.getState();
  return {
    scriptText: c.scriptText,
    teleprompter: c.teleprompter,
    activeSlideIndex: useSlidesStore.getState().activeSlideIndex,
    targetSlideIndex: c.targetSlideIndex,
    jumpSignal: c.jumpSignal,
    lastSpeechAt: c.lastSpeechAt,
  };
}

/**
 * Main-window side of the prompter: mirrors script/scroll/slide state to the
 * "prompter" window (emitTo), re-sending everything when it reports ready, and
 * keeps the open flag honest when the user closes the window themselves.
 * Also feeds the native strip when that fallback is active.
 */
export function usePrompterSync(): void {
  useEffect(() => {
    const send = (state: PrompterState) => {
      const { open, mode } = usePrompterWindow.getState();
      if (!open || mode !== "window") return;
      ipcEmitTo("prompter", PROMPTER_STATE_EVENT, state).catch(() => {});
    };

    const unsubCaptions = useCaptions.subscribe((s, prev) => {
      const { open, mode } = usePrompterWindow.getState();
      if (!open) return;
      if (mode === "native") {
        if (s.scriptText !== prev.scriptText) setPrompterText(s.scriptText || PLACEHOLDER).catch(() => {});
        return;
      }
      const diff: PrompterState = {};
      if (s.scriptText !== prev.scriptText) diff.scriptText = s.scriptText;
      if (s.teleprompter !== prev.teleprompter) diff.teleprompter = s.teleprompter;
      if (s.targetSlideIndex !== prev.targetSlideIndex) diff.targetSlideIndex = s.targetSlideIndex;
      if (s.jumpSignal !== prev.jumpSignal) diff.jumpSignal = s.jumpSignal;
      if (s.lastSpeechAt !== prev.lastSpeechAt) diff.lastSpeechAt = s.lastSpeechAt;
      if (Object.keys(diff).length > 0) send(diff);
    });

    const unsubSlides = useSlidesStore.subscribe((s, prev) => {
      if (s.activeSlideIndex !== prev.activeSlideIndex) send({ activeSlideIndex: s.activeSlideIndex });
    });

    // Opening (or switching mode) pushes the whole state once.
    const unsubOpen = usePrompterWindow.subscribe((s, prev) => {
      if (!s.open || (prev.open && prev.mode === s.mode)) return;
      if (s.mode === "native") setPrompterText(useCaptions.getState().scriptText || PLACEHOLDER).catch(() => {});
      else send(fullState());
    });

    let alive = true;
    const unlisten: Array<() => void> = [];
    ipcListen(PROMPTER_READY_EVENT, () => send(fullState())).then((u) => (alive ? unlisten.push(u) : u()));
    ipcListen(PROMPTER_CLOSED_EVENT, () => {
      if (usePrompterWindow.getState().mode === "window") usePrompterWindow.setState({ open: false, mode: null });
    }).then((u) => (alive ? unlisten.push(u) : u()));

    return () => {
      alive = false;
      unsubCaptions();
      unsubSlides();
      unsubOpen();
      unlisten.forEach((u) => u());
    };
  }, []);
}
