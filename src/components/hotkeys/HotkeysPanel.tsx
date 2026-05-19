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
        <p className="text-[10px] font-mono font-medium text-[#464554] uppercase tracking-wider">Keyboard Shortcuts</p>
        <button
          onClick={resetShortcuts}
          className="text-[10px] font-mono text-[#c0c1ff] hover:text-[#8083ff] transition-colors"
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
              className="bg-[#171f33] rounded-lg border border-[#464554]/30 p-2.5 flex items-center justify-between gap-3 group hover:border-[#464554]/50 transition-all"
            >
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-semibold text-[#dae2fd]">{sh.name}</p>
                <p className="text-[10px] font-mono text-[#908fa0] truncate">{sh.description}</p>
              </div>

              <div className="shrink-0 flex items-center gap-1.5">
                <button
                  onClick={() => setRemappingId(isRemapping ? null : sh.id)}
                  className={`px-2.5 py-1.5 rounded text-[10px] font-mono font-medium border min-w-[70px] text-center transition-all ${
                    isRemapping
                      ? "bg-[#ff516a]/15 border-[#ff516a]/40 text-[#ff516a] animate-pulse"
                      : "bg-[#0b1326] border-[#464554]/30 text-[#c0c1ff] hover:border-[#c0c1ff]/50"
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

      <div className="bg-[#131b2e] border border-[#464554]/20 rounded-lg p-3 text-[11px] font-mono text-[#908fa0] leading-relaxed">
        <div className="flex gap-2 items-start">
          <span className="material-symbols-outlined text-[#c0c1ff]" style={{ fontSize: 16 }}>info</span>
          <p>
            Shortcuts are active globally when you are not typing inside text input boxes or textareas.
          </p>
        </div>
      </div>
    </div>
  );
}
