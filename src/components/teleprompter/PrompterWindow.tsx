import { useEffect } from "react";
import Teleprompter from "./Teleprompter";
import { ipcEmit, ipcListen } from "../../services/ipc";
import { useCaptions } from "../../store/useCaptions";
import { useSlidesStore } from "../../store/useSlidesStore";
import {
  PROMPTER_STATE_EVENT,
  PROMPTER_READY_EVENT,
  PROMPTER_CLOSED_EVENT,
  type PrompterState,
} from "../../hooks/usePrompterSync";

/**
 * Root of the separate always-on-top "prompter" window (index.html?view=prompter).
 * Holds no state of its own: the main window mirrors script, scroll config,
 * slide position and speech activity here, and this hydrates the local stores
 * the full-bleed <Teleprompter embedded /> reads.
 */
export default function PrompterWindow() {
  useEffect(() => {
    document.title = "Prompter";
    let alive = true;
    let unlisten: (() => void) | null = null;

    ipcListen<PrompterState>(PROMPTER_STATE_EVENT, (p) => {
      if (!p) return;
      const patch: Partial<ReturnType<typeof useCaptions.getState>> = {};
      if (p.scriptText !== undefined) patch.scriptText = p.scriptText;
      // setState (not setTeleprompter): this window must not write the shared localStorage config.
      if (p.teleprompter) patch.teleprompter = { ...p.teleprompter, visible: true };
      if (p.targetSlideIndex !== undefined) patch.targetSlideIndex = p.targetSlideIndex;
      if (p.jumpSignal !== undefined) patch.jumpSignal = p.jumpSignal;
      if (p.lastSpeechAt !== undefined) patch.lastSpeechAt = p.lastSpeechAt;
      if (Object.keys(patch).length > 0) useCaptions.setState(patch);
      if (p.activeSlideIndex !== undefined) useSlidesStore.setState({ activeSlideIndex: p.activeSlideIndex });
    }).then((u) => {
      if (!alive) {
        u();
        return;
      }
      unlisten = u;
      // Listener is live: ask the main window for the full state.
      ipcEmit(PROMPTER_READY_EVENT).catch(() => {});
    });

    const onClosed = () => {
      ipcEmit(PROMPTER_CLOSED_EVENT).catch(() => {});
    };
    window.addEventListener("pagehide", onClosed);
    window.addEventListener("beforeunload", onClosed);

    return () => {
      alive = false;
      unlisten?.();
      window.removeEventListener("pagehide", onClosed);
      window.removeEventListener("beforeunload", onClosed);
    };
  }, []);

  return (
    <div className="w-screen h-screen overflow-hidden bg-[#0b0b0c]">
      <Teleprompter embedded />
    </div>
  );
}
