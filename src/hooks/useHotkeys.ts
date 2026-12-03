import { useEffect } from "react";
import { useLayout } from "../store/useLayout";
import { useRecording } from "../store/useRecording";
import { useCaptions } from "../store/useCaptions";
import { useHotkeysStore } from "../store/useHotkeysStore";
import { usePrompterWindow } from "../store/usePrompterWindow";
import type { LayoutId } from "../types";

/**
 * Registers global keyboard shortcuts per configured useHotkeysStore
 */
export function useHotkeys() {
  const { setLayout } = useLayout();
  const { state, addChapter, elapsedMs } = useRecording();
  const { setTeleprompter, teleprompter } = useCaptions();
  const { shortcuts } = useHotkeysStore();

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      // Match dynamic shortcuts
      for (const shortcut of shortcuts) {
        const matchesCtrl = !!shortcut.ctrlKey === e.ctrlKey;
        const matchesShift = !!shortcut.shiftKey === e.shiftKey;
        const matchesAlt = !!shortcut.altKey === e.altKey;

        let matchesKey = false;
        if (shortcut.code && e.code === shortcut.code) {
          matchesKey = true;
        } else if (e.key.toLowerCase() === shortcut.key.toLowerCase()) {
          matchesKey = true;
        }

        if (matchesKey && matchesCtrl && matchesShift && matchesAlt) {
          e.preventDefault();
          executeShortcut(shortcut.id);
          break;
        }
      }
    }

    function executeShortcut(id: string) {
      if (id.startsWith("layout-")) {
        const num = parseInt(id.replace("layout-", ""));
        if (num >= 1 && num <= 6) {
          setLayout(num as LayoutId);
        }
      } else if (id === "toggle-record") {
        window.dispatchEvent(new CustomEvent("toggle-recording"));
      } else if (id === "add-chapter") {
        if (state === "recording") {
          addChapter({
            id: crypto.randomUUID(),
            timestamp: elapsedMs,
            label: `Chapter at ${formatMs(elapsedMs)}`,
          });
        }
      } else if (id === "toggle-prompter") {
        void usePrompterWindow.getState().toggle();
      } else if (id === "mirror-prompter") {
        setTeleprompter({ mirrored: !teleprompter.mirrored });
      } else if (id === "slide-next") {
        window.dispatchEvent(new CustomEvent("slide-next"));
      } else if (id === "slide-prev") {
        window.dispatchEvent(new CustomEvent("slide-prev"));
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [state, elapsedMs, teleprompter, setLayout, addChapter, setTeleprompter, shortcuts]);
}

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return `${String(h).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

