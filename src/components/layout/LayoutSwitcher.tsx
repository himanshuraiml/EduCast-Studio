import { motion } from "framer-motion";
import { LAYOUTS } from "../../compositing/layouts";
import { useLayout } from "../../store/useLayout";
import type { LayoutId } from "../../types";

const LAYOUT_ICONS: Record<number, React.ReactNode> = {
  1: (
    <svg viewBox="0 0 22 16" fill="currentColor" className="w-[22px] h-4">
      <rect x="0.5" y="0.5" width="21" height="15" rx="1.5" opacity="0.25" />
      <rect x="14.5" y="9" width="6.5" height="6" rx="1" />
    </svg>
  ),
  2: (
    <svg viewBox="0 0 22 16" fill="currentColor" className="w-[22px] h-4">
      <rect x="0.5" y="0.5" width="9.5" height="15" rx="1.5" />
      <rect x="12" y="0.5" width="9.5" height="15" rx="1.5" />
    </svg>
  ),
  3: (
    <svg viewBox="0 0 22 16" fill="currentColor" className="w-[22px] h-4">
      <rect x="0.5" y="0.5" width="14" height="15" rx="1.5" />
      <rect x="16" y="0.5" width="5.5" height="5" rx="1" opacity="0.6" />
    </svg>
  ),
  4: (
    <svg viewBox="0 0 22 16" fill="currentColor" className="w-[22px] h-4">
      <rect x="0.5" y="0.5" width="21" height="10.5" rx="1.5" opacity="0.25" />
      <rect x="7.5" y="12.5" width="7" height="3" rx="1" />
    </svg>
  ),
  5: (
    <svg viewBox="0 0 22 16" fill="currentColor" className="w-[22px] h-4">
      <rect x="3" y="0.5" width="16" height="15" rx="1.5" />
    </svg>
  ),
  6: (
    // Whiteboard: blank canvas with a small pen stroke
    <svg viewBox="0 0 22 16" fill="none" className="w-[22px] h-4">
      <rect x="0.5" y="0.5" width="21" height="15" rx="1.5" stroke="currentColor" strokeWidth="1" opacity="0.5" />
      <path d="M5 11 Q9 6 13 9 Q15 10.5 17 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.9" />
      <circle cx="17" cy="8" r="1" fill="currentColor" opacity="0.9" />
    </svg>
  ),
};

export default function LayoutSwitcher() {
  const { activeLayout, setLayout } = useLayout();

  return (
    <div
      className="flex items-center gap-0.5 p-1 bg-[#252525] rounded-lg border border-[#444444]/30"
      role="radiogroup"
      aria-label="Compositing layout"
    >
      {LAYOUTS.map((layout) => {
        const isActive = activeLayout === layout.id;
        return (
          <button
            key={layout.id}
            role="radio"
            aria-checked={isActive}
            aria-label={`Layout ${layout.id}: ${layout.name}`}
            title={`${layout.name} — ${layout.description}\nHotkey: ${layout.id}`}
            onClick={() => setLayout(layout.id as LayoutId)}
            className={`relative flex items-center justify-center w-9 h-8 rounded transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c0c1ff] ${
              isActive ? "text-[#0d0096]" : "text-[#908fa0] hover:text-[#c7c4d7]"
            }`}
          >
            {isActive && (
              <motion.div
                layoutId="layout-pill"
                className="absolute inset-0 bg-[#c0c1ff] rounded shadow-sm"
                transition={{ type: "spring", stiffness: 500, damping: 40 }}
              />
            )}
            <span className="relative z-10">
              {LAYOUT_ICONS[layout.id]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
