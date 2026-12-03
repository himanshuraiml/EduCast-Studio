import { motion, AnimatePresence } from "framer-motion";
import ScreenSourcePicker from "./ScreenSourcePicker";
import { Key } from "../primitives";
import type { CaptureTarget } from "../../services/nativeDevices";

interface Props {
  open: boolean;
  onClose: () => void;
  selectedId?: string;
  selectedKind?: "display" | "window";
  onSelect?: (target: CaptureTarget) => void;
}

export default function ScreenSourceModal({
  open,
  onClose,
  selectedId,
  selectedKind,
  onSelect,
}: Props) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="relative w-full max-w-xl rounded-lg bg-[var(--g1)] border border-[var(--ln)] shadow-2xl overflow-hidden flex flex-col z-10"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--ln)] bg-[var(--g2)]">
              <div>
                <h3 className="font-semibold text-sm text-[var(--t0)]">Select Screen / Window / PPT Source</h3>
                <p className="text-[11px] text-[var(--t2)]">
                  Pick any running application window, PowerPoint/Keynote slides, or full display.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-6 h-6 rounded flex items-center justify-center text-[var(--t3)] hover:text-[var(--t0)] hover:bg-[var(--g3)] text-sm font-mono"
              >
                ✕
              </button>
            </div>

            {/* Content */}
            <div className="p-4">
              <ScreenSourcePicker
                selectedId={selectedId}
                selectedKind={selectedKind}
                onSelect={(t) => {
                  onSelect?.(t);
                }}
              />
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-[var(--ln)] bg-[var(--g2)] text-xs text-[var(--t2)] font-mono">
              <span>Changes apply instantly to the stage preview.</span>
              <Key variant="primary" onClick={onClose}>
                Done
              </Key>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
