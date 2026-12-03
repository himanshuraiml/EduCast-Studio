import { useState, useEffect } from "react";
import { useHotkeysStore, Shortcut } from "../../store/useHotkeysStore";

export default function HotkeysPanel() {
  const { shortcuts, updateShortcut, resetShortcuts } = useHotkeysStore();
  const [remappingId, setRemappingId] = useState<string | null>(null);

  useEffect(() => {
    if (!remappingId) return;

    function handleKeyDown(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();

      // Don't capture naked modifier presses (Ctrl, Shift, Alt, Meta)
      if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) {
        return;
      }

      const updates: Partial<Shortcut> = {
        key: e.key === " " ? " " : e.key,
        code: e.code,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      };

      updateShortcut(remappingId!, updates);
      setRemappingId(null);
    }

    const timer = setTimeout(() => {
      window.addEventListener("keydown", handleKeyDown, true);
    }, 50);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [remappingId, updateShortcut]);

  function getReadableKey(shortcut: Shortcut): string {
    const parts: string[] = [];
    if (shortcut.ctrlKey) parts.push("Ctrl");
    if (shortcut.shiftKey) parts.push("Shift");
    if (shortcut.altKey) parts.push("Alt");
    
    let keyName = shortcut.key;
    if (shortcut.code === "Space" || keyName === " ") {
      keyName = "Space";
    } else if (keyName.length === 1) {
      keyName = keyName.toUpperCase();
    }
    parts.push(keyName);
    return parts.join(" + ");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-mono font-medium text-[var(--t3)] uppercase tracking-wider">Keyboard Shortcuts</p>
        <button
          onClick={resetShortcuts}
          className="text-[10px] font-mono text-[var(--sel)] hover:underline transition-colors"
          title="Reset to factory defaults"
        >
          Reset All
        </button>
      </div>

      <div className="flex flex-col gap-2">
        {shortcuts.map((sh) => {
          const isRemapping = remappingId === sh.id;
          return (
            <div
              key={sh.id}
              className="bg-[var(--g2)] rounded-lg border border-[var(--ln)] p-2.5 flex items-center justify-between gap-3 group hover:border-[var(--ln2)] transition-all"
            >
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-semibold text-[var(--t0)]">{sh.name}</p>
                <p className="text-[10px] font-mono text-[var(--t2)] truncate">{sh.description}</p>
              </div>

              <div className="shrink-0 flex items-center gap-1.5">
                <button
                  onClick={() => setRemappingId(isRemapping ? null : sh.id)}
                  className={`px-2.5 py-1.5 rounded text-[10px] font-mono font-medium border min-w-[70px] text-center transition-all ${
                    isRemapping
                      ? "bg-[var(--tally-wash)] border-[var(--tally)] text-[var(--tally)] animate-pulse"
                      : "bg-[var(--g1)] border-[var(--ln)] text-[var(--sel)] hover:border-[var(--sel)]"
                  }`}
                  aria-live="polite"
                >
                  {isRemapping ? "Press Key…" : getReadableKey(sh)}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Multi-Camera fixed shortcuts */}
      <div>
        <p className="text-[10px] font-mono font-medium text-[var(--t3)] uppercase tracking-wider mb-2">Multi-Camera Switching</p>
        <div className="flex flex-col gap-2">
          {Array.from({ length: 9 }, (_, i) => i + 1).map((n) => (
            <div
              key={n}
              className="bg-[var(--g2)] rounded-lg border border-[var(--ln)] p-2.5 flex items-center justify-between gap-3"
            >
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-semibold text-[var(--t0)]">{n}</p>
                <p className="text-[10px] font-mono text-[var(--t2)]">Switch live camera to slot {n}</p>
              </div>
              <div className="shrink-0">
                <span className="px-2.5 py-1.5 rounded text-[10px] font-mono font-medium border bg-[var(--g1)] border-[var(--ln)] text-[var(--t2)] select-none">
                  Alt + {n}
                </span>
              </div>
            </div>
          ))}
        </div>
        <p className="text-[10px] font-mono text-[var(--t3)] mt-2 pl-1">These shortcuts are fixed and cannot be remapped.</p>
      </div>

      <div className="bg-[var(--g0)] border border-[var(--ln)] rounded-lg p-3 text-[11px] font-mono text-[var(--t2)] leading-relaxed">
        <div className="flex gap-2 items-start">
          <span className="material-symbols-outlined text-[var(--sel)]" style={{ fontSize: 16 }}>info</span>
          <p>
            Shortcuts are active globally when you are not typing inside text input boxes or textareas.
          </p>
        </div>
      </div>
    </div>
  );
}
