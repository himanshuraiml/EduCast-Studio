import { create } from "zustand";
import { openPrompterWindow, closePrompterWindow, setPrompterVisible } from "../services/nativeDevices";

/**
 * Open/closed state of the teleprompter. "window" is the separate always-on-top
 * Tauri window rendering Teleprompter.tsx; "native" is the compact on-stage
 * NSView strip, used only as a fallback when the window cannot be created.
 */
interface PrompterWindowState {
  open: boolean;
  mode: "window" | "native" | null;
  toggle: () => Promise<void>;
  close: () => Promise<void>;
}

export const usePrompterWindow = create<PrompterWindowState>((set, get) => ({
  open: false,
  mode: null,

  toggle: async () => {
    if (get().open) return get().close();
    // Optimistic: the window's "ready" event may arrive before open_prompter_window resolves.
    set({ open: true, mode: "window" });
    try {
      await openPrompterWindow();
    } catch {
      set({ mode: "native" });
      setPrompterVisible(true).catch(() => {});
    }
  },

  close: async () => {
    const { mode } = get();
    set({ open: false, mode: null });
    if (mode === "native") {
      setPrompterVisible(false).catch(() => {});
    } else {
      await closePrompterWindow().catch(() => {});
    }
  },
}));
