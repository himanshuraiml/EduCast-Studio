import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import BrandingPanel from "../branding/BrandingPanel";
import HotkeysPanel from "../hotkeys/HotkeysPanel";
import type { BrandingConfig } from "../../types";

interface Props {
  open: boolean;
  onClose: () => void;
  branding: BrandingConfig;
  onChangeBranding: (cfg: Partial<BrandingConfig>) => void;
}

type SettingsTab = "branding" | "hotkeys" | "about";

export default function PreferencesModal({
  open,
  onClose,
  branding,
  onChangeBranding,
}: Props) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("branding");

  const TABS: Array<{ id: SettingsTab; label: string; icon: string }> = [
    { id: "branding", label: "Branding", icon: "palette"  },
    { id: "hotkeys",  label: "Hotkeys",  icon: "keyboard" },
    { id: "about",    label: "About",    icon: "info"     },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="preferences-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 12 }}
            transition={{ type: "spring", stiffness: 400, damping: 35 }}
            className="bg-[#1c1c1c] border border-[#444444]/30 rounded-2xl w-[760px] h-[520px] flex shadow-2xl overflow-hidden text-[#dae2fd]"
          >
            {/* ── LEFT COLUMN: Navigation ── */}
            <div className="w-[200px] shrink-0 bg-[#121212] border-r border-[#444444]/20 flex flex-col p-4">
              <div className="flex items-center gap-2 mb-6 px-1">
                <span className="material-symbols-outlined text-[#c0c1ff]" style={{ fontSize: 20 }}>settings</span>
                <span className="text-xs font-mono font-semibold tracking-wider text-[#dae2fd]">PREFERENCES</span>
              </div>

              <div className="flex flex-col gap-1.5 flex-1">
                {TABS.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all ${
                      activeTab === tab.id
                        ? "bg-[#c0c1ff]/10 text-[#c0c1ff] border-r-2 border-[#c0c1ff] font-medium"
                        : "text-[#908fa0] hover:bg-[#2e2e2e]/40 hover:text-[#dae2fd]"
                    }`}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 18 }}>{tab.icon}</span>
                    <span className="text-[11px] font-mono tracking-wide uppercase">{tab.label}</span>
                  </button>
                ))}
              </div>

              <button
                onClick={onClose}
                className="mt-auto flex items-center justify-center gap-2 py-2 rounded-lg border border-[#444444]/30 text-xs font-mono text-[#908fa0] hover:text-[#dae2fd] hover:border-[#908fa0]/50 transition-colors w-full"
              >
                Close Settings
              </button>
            </div>

            {/* ── RIGHT COLUMN: Content Panel ── */}
            <div className="flex-1 flex flex-col overflow-hidden bg-[#0d0d0d]">
              <div className="px-6 py-4 border-b border-[#444444]/20 flex items-center justify-between shrink-0">
                <h3 className="text-sm font-semibold tracking-wide uppercase font-mono text-[#dae2fd]">
                  {TABS.find((t) => t.id === activeTab)?.label} Settings
                </h3>
              </div>

              <div className="flex-1 overflow-y-auto p-6 min-h-0">
                {activeTab === "branding" && (
                  <div className="flex flex-col gap-4 max-w-[480px]">
                    <p className="text-[11px] font-mono text-[#908fa0] leading-relaxed mb-1">
                      Configure custom lower-thirds, name cards, overlays, and watermark transparency.
                    </p>
                    <BrandingPanel config={branding} onChange={onChangeBranding} />
                  </div>
                )}

                {activeTab === "hotkeys" && (
                  <div className="flex flex-col gap-4">
                    <p className="text-[11px] font-mono text-[#908fa0] leading-relaxed mb-1">
                      Remap dynamic session keyboard triggers. Click any bind pill to enter record mode.
                    </p>
                    <HotkeysPanel />
                  </div>
                )}

                {activeTab === "about" && (
                  <div className="flex flex-col gap-5 max-w-[480px]">
                    <div className="bg-[#121212] border border-[#444444]/30 rounded-xl p-4 flex flex-col gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-[#c0c1ff]/10 flex items-center justify-center border border-[#c0c1ff]/30">
                          <span className="material-symbols-outlined text-[#c0c1ff]" style={{ fontSize: 24 }}>movie</span>
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-[#dae2fd]">EduCast Studio Pro</h4>
                          <p className="text-[10px] font-mono text-[#908fa0]">v2.4.0 • Desktop Client</p>
                        </div>
                      </div>
                      <p className="text-[11px] font-mono text-[#908fa0] leading-relaxed">
                        A beautiful, ultra-premium screen recorder and learning presentation workstation powered by dynamic AI layouts, transcription pipelines, and Google Stitch design tokens.
                      </p>
                    </div>

                    <div className="flex flex-col gap-2">
                      <h5 className="text-[10px] font-bold font-mono text-[#444444] uppercase tracking-wider">System Specifications</h5>
                      <div className="bg-[#252525]/40 border border-[#444444]/15 rounded-lg px-3 py-2 flex flex-col gap-1.5 text-[10px] font-mono text-[#908fa0]">
                        <div className="flex justify-between"><span>Architecture</span><span className="text-[#dae2fd]">arm64 (macOS WebKit)</span></div>
                        <div className="flex justify-between"><span>Tauri Core</span><span className="text-[#dae2fd]">v2.1.2</span></div>
                        <div className="flex justify-between"><span>Updates</span><span className="text-[#10b981]">Up to Date</span></div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
