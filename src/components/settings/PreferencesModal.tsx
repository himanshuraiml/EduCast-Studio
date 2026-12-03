import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import BrandingPanel from "../branding/BrandingPanel";
import HotkeysPanel from "../hotkeys/HotkeysPanel";
import { useTheme, type ThemePreference, getResolvedTheme } from "../../store/useTheme";
import type { BrandingConfig } from "../../types";

interface Props {
  open: boolean;
  onClose: () => void;
  branding: BrandingConfig;
  onChangeBranding: (cfg: Partial<BrandingConfig>) => void;
}

type SettingsTab = "appearance" | "branding" | "hotkeys" | "about";

export default function PreferencesModal({
  open,
  onClose,
  branding,
  onChangeBranding,
}: Props) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("appearance");
  const { preference, setPreference } = useTheme();

  const TABS: Array<{ id: SettingsTab; label: string; icon: string }> = [
    { id: "appearance", label: "Appearance", icon: "contrast" },
    { id: "branding",   label: "Branding",   icon: "palette"  },
    { id: "hotkeys",    label: "Hotkeys",    icon: "keyboard" },
    { id: "about",      label: "About",      icon: "info"     },
  ];

  const THEMES: Array<{
    id: ThemePreference;
    label: string;
    description: string;
    previewBg: string;
    previewBorder: string;
    previewText: string;
    accentColor: string;
  }> = [
    {
      id: "dark",
      label: "Studio Dark",
      description: "Neutral ground (#0D0F11). Minimizes glare and keeps focus on media.",
      previewBg: "#0D0F11",
      previewBorder: "#2B3136",
      previewText: "#E9ECEF",
      accentColor: "#3FD0E6",
    },
    {
      id: "light",
      label: "Studio Light",
      description: "Crisp daylight ground (#F5F3F0). High contrast for bright venues.",
      previewBg: "#F5F3F0",
      previewBorder: "#E3DED8",
      previewText: "#1C1917",
      accentColor: "#0891B2",
    },
    {
      id: "system",
      label: "Match System",
      description: "Follows macOS / Windows OS dark/light mode preference automatically.",
      previewBg: "linear-gradient(135deg, #0D0F11 50%, #F5F3F0 50%)",
      previewBorder: "#3A4148",
      previewText: "#AEB6BD",
      accentColor: "#3FD0E6",
    },
  ];

  const resolved = getResolvedTheme(preference);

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
            className="bg-[var(--g1)] border border-[var(--ln)] rounded-[var(--r-xl)] w-[760px] h-[540px] flex shadow-2xl overflow-hidden text-[var(--t0)] font-[var(--font-ui)]"
          >
            {/* ── LEFT COLUMN: Navigation ── */}
            <div className="w-[200px] shrink-0 bg-[var(--g2)] border-r border-[var(--ln)] flex flex-col p-4">
              <div className="flex items-center gap-2 mb-6 px-1">
                <span className="material-symbols-outlined text-[var(--sel)]" style={{ fontSize: 20 }}>settings</span>
                <span className="text-xs font-[var(--font-mono)] font-semibold tracking-wider text-[var(--t0)]">PREFERENCES</span>
              </div>

              <div className="flex flex-col gap-1.5 flex-1">
                {TABS.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-[var(--r)] text-left transition-all ${
                      activeTab === tab.id
                        ? "bg-[var(--sel-w)] text-[var(--sel)] border-r-2 border-[var(--sel)] font-medium"
                        : "text-[var(--t2)] hover:bg-[var(--g3)] hover:text-[var(--t0)]"
                    }`}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 18 }}>{tab.icon}</span>
                    <span className="text-[11px] font-[var(--font-mono)] tracking-wide uppercase">{tab.label}</span>
                  </button>
                ))}
              </div>

              <button
                onClick={onClose}
                className="mt-auto flex items-center justify-center gap-2 py-2 rounded-[var(--r)] border border-[var(--ln)] text-xs font-[var(--font-mono)] text-[var(--t2)] hover:text-[var(--t0)] hover:border-[var(--ln2)] transition-colors w-full"
              >
                Close Settings
              </button>
            </div>

            {/* ── RIGHT COLUMN: Content Panel ── */}
            <div className="flex-1 flex flex-col overflow-hidden bg-[var(--g0)]">
              <div className="px-6 py-4 border-b border-[var(--ln)] flex items-center justify-between shrink-0 bg-[var(--g1)]">
                <h3 className="text-sm font-semibold tracking-wide uppercase font-[var(--font-mono)] text-[var(--t0)]">
                  {TABS.find((t) => t.id === activeTab)?.label} Settings
                </h3>
              </div>

              <div className="flex-1 overflow-y-auto p-6 min-h-0">
                {activeTab === "appearance" && (
                  <div className="flex flex-col gap-5 max-w-[500px]">
                    <div>
                      <h4 className="text-xs font-bold font-[var(--font-panel)] tracking-wider uppercase text-[var(--t3)] mb-1">
                        Studio Theme
                      </h4>
                      <p className="text-[11px] font-[var(--font-mono)] text-[var(--t2)] leading-relaxed">
                        Select your preferred workstation contrast. Changes take effect immediately.
                      </p>
                    </div>

                    <div className="flex flex-col gap-3">
                      {THEMES.map((th) => {
                        const isSelected = preference === th.id;
                        return (
                          <button
                            key={th.id}
                            type="button"
                            onClick={() => setPreference(th.id)}
                            className={`flex items-start gap-4 p-3.5 rounded-[var(--r-lg)] border text-left transition-all ${
                              isSelected
                                ? "bg-[var(--sel-w)] border-[var(--sel)] ring-1 ring-[var(--sel)]"
                                : "bg-[var(--g1)] border-[var(--ln)] hover:border-[var(--ln2)] hover:bg-[var(--g2)]"
                            }`}
                          >
                            {/* Miniature Window Preview */}
                            <div
                              className="w-16 h-12 rounded-[var(--r-sm)] border shrink-0 flex flex-col overflow-hidden shadow-sm"
                              style={{
                                background: th.previewBg,
                                borderColor: th.previewBorder,
                              }}
                            >
                              {/* Mini Header */}
                              <div
                                className="h-2.5 px-1 flex items-center gap-0.5 border-b"
                                style={{ borderColor: th.previewBorder, background: "rgba(0,0,0,0.15)" }}
                              >
                                <span className="w-1 h-1 rounded-full" style={{ background: th.accentColor }} />
                                <span className="w-4 h-0.5 rounded-full" style={{ background: th.previewBorder }} />
                              </div>
                              {/* Mini Body */}
                              <div className="flex-1 p-1 flex gap-1">
                                <div className="w-3/5 h-full rounded-[2px]" style={{ background: "rgba(128,128,128,0.2)" }} />
                                <div className="w-2/5 h-full rounded-[2px]" style={{ background: "rgba(128,128,128,0.1)" }} />
                              </div>
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-[var(--t0)]">{th.label}</span>
                                {isSelected && (
                                  <span className="text-[10px] font-[var(--font-mono)] font-bold text-[var(--sel)] flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--sel)] inline-block" />
                                    ACTIVE
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-[var(--font-mono)] text-[var(--t2)] mt-0.5 leading-relaxed">
                                {th.description}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="p-3 rounded-[var(--r)] bg-[var(--g1)] border border-[var(--ln)] flex items-center justify-between text-[11px] font-[var(--font-mono)] text-[var(--t2)]">
                      <span>Active palette resolution:</span>
                      <span className="text-[var(--t0)] font-bold uppercase">
                        {resolved} {preference === "system" ? "(Auto-synced)" : ""}
                      </span>
                    </div>
                  </div>
                )}

                {activeTab === "branding" && (
                  <div className="flex flex-col gap-4 max-w-[480px]">
                    <p className="text-[11px] font-[var(--font-mono)] text-[var(--t2)] leading-relaxed mb-1">
                      Configure custom lower-thirds, name cards, overlays, and watermark transparency.
                    </p>
                    <BrandingPanel config={branding} onChange={onChangeBranding} />
                  </div>
                )}

                {activeTab === "hotkeys" && (
                  <div className="flex flex-col gap-4">
                    <p className="text-[11px] font-[var(--font-mono)] text-[var(--t2)] leading-relaxed mb-1">
                      Remap dynamic session keyboard triggers. Click any bind pill to enter record mode.
                    </p>
                    <HotkeysPanel />
                  </div>
                )}

                {activeTab === "about" && (
                  <div className="flex flex-col gap-5 max-w-[480px]">
                    <div className="bg-[var(--g1)] border border-[var(--ln)] rounded-[var(--r-lg)] p-4 flex flex-col gap-3">
                      <div className="flex items-center gap-3">
                        <img src="/app-icon.png" alt="EduCast Studio" className="w-11 h-11 rounded-[var(--r-md)] shadow-md border border-white/10 object-cover" />
                        <div>
                          <h4 className="text-sm font-bold text-[var(--t0)]">EduCast Studio</h4>
                          <p className="text-[10px] font-[var(--font-mono)] text-[var(--t2)]">v0.1.3 • Broadcast Capture Workstation</p>
                        </div>
                      </div>
                      <p className="text-[11px] font-[var(--font-mono)] text-[var(--t2)] leading-relaxed">
                        An instrument-grade screen recorder and lecture presentation workstation for technical educators, powered by native libobs pipelines, deterministic dual-theme tokens, and stream-copy editing.
                      </p>
                    </div>

                    <div className="flex flex-col gap-2">
                      <h5 className="text-[10px] font-bold font-[var(--font-mono)] text-[var(--t3)] uppercase tracking-wider">System Specifications</h5>
                      <div className="bg-[var(--g1)] border border-[var(--ln)] rounded-[var(--r)] px-3 py-2 flex flex-col gap-1.5 text-[10px] font-[var(--font-mono)] text-[var(--t2)]">
                        <div className="flex justify-between"><span>Architecture</span><span className="text-[var(--t0)]">arm64 (macOS WebKit)</span></div>
                        <div className="flex justify-between"><span>Tauri Core</span><span className="text-[var(--t0)]">v2.1.2</span></div>
                        <div className="flex justify-between"><span>Capture Engine</span><span className="text-[var(--t0)]">libobs (Native)</span></div>
                        <div className="flex justify-between"><span>Updates</span><span className="text-[var(--good)]">Up to Date</span></div>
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
