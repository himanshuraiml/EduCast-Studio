import { useState, useEffect } from "react";
import BrandingPanel from "../branding/BrandingPanel";
import HotkeysPanel from "../hotkeys/HotkeysPanel";
import AudioMixer from "../audio/AudioMixer";
import type { BrandingConfig } from "../../types";

interface Props {
  branding: BrandingConfig;
  onChangeBranding: (cfg: Partial<BrandingConfig>) => void;
}

type Tab = "general" | "hotkeys" | "mixer" | "about";

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: "general", label: "General",     icon: "tune"      },
  { id: "hotkeys", label: "Hotkeys",     icon: "keyboard"  },
  { id: "mixer",   label: "Audio Mixer", icon: "equalizer" },
  { id: "about",   label: "About",       icon: "info"      },
];

const META: Record<Tab, { title: string; sub: string }> = {
  general: { title: "General",     sub: "Configure branding, lower-thirds, watermarks, and session defaults."         },
  hotkeys: { title: "Hotkeys",     sub: "Remap dynamic session keyboard triggers. Click any bind to enter record mode."},
  mixer:   { title: "Audio Mixer", sub: "Configure multi-channel routing, levels, and monitoring."                    },
  about:   { title: "About",       sub: ""                                                                             },
};

function SlideDetection() {
  const [ssim, setSsim] = useState(65);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("educast_ssim_threshold");
      if (saved) setSsim(Number(saved));
    } catch { /* ignore */ }
  }, []);

  const handleChange = (value: number) => {
    setSsim(value);
    try { localStorage.setItem("educast_ssim_threshold", String(value)); } catch { /* ignore */ }
  };

  return (
    <div className="mt-8">
      <h3 className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#06b6d4] mb-4">Slide Change Sensitivity</h3>
      <div className="border border-[#2d3449] rounded-xl px-5 py-5">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h4 className="text-[13px] font-semibold text-[#dae2fd]">OpenCV Pixel Diff SSIM Threshold</h4>
            <p className="text-[11px] font-mono text-[#464554] mt-1.5 leading-relaxed">
              Adjust the structural similarity index to detect slide transitions.<br />
              Lower values trigger changes more easily.
            </p>
          </div>
          <span className="text-[10px] font-mono font-bold text-[#908fa0] bg-[#131b2e] border border-[#2d3449] px-2.5 py-1 rounded-lg ml-4 shrink-0">
            {ssim}%
          </span>
        </div>
        <input
          type="range" min={0} max={100} value={ssim}
          onChange={(e) => handleChange(Number(e.target.value))}
          className="w-full cursor-pointer"
          style={{ accentColor: "#c0c1ff" }}
        />
        <div className="flex justify-between mt-2">
          <span className="text-[9px] font-mono text-[#464554]">High Sensitivity (0%)</span>
          <span className="text-[9px] font-mono text-[#464554]">Low Sensitivity (100%)</span>
        </div>
      </div>
    </div>
  );
}

function AboutPanel() {
  const rows = [
    { label: "Architecture", value: "arm64 (macOS WebKit)" },
    { label: "Tauri Core",   value: "v2.1.2"               },
    { label: "App Version",  value: "v2.4.0"               },
    { label: "Updates",      value: "Up to Date"           },
  ];
  return (
    <div className="flex flex-col gap-6 max-w-[540px]">
      <div className="bg-[#131b2e] border border-[#2d3449] rounded-xl p-6 flex flex-col gap-5 shadow-[0_8px_24px_rgba(0,0,0,0.2)]">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-[#6366f1] to-[#a855f7] flex items-center justify-center shadow-lg shrink-0">
            <span className="material-symbols-outlined text-white" style={{ fontSize: 26 }}>school</span>
          </div>
          <div>
            <h4 className="text-base font-bold text-[#dae2fd]">EduCast Studio Pro</h4>
            <p className="text-[11px] font-mono text-[#a855f7] font-semibold tracking-wider uppercase mt-0.5">Developed by Dr. Himanshu Rai</p>
          </div>
        </div>
        
        <p className="text-[12px] font-mono text-[#908fa0] leading-relaxed">
          An advanced presentation and recording workstation designed for educators. Powering
          high-performance screen captures, dynamic canvas layouts, and instant transcription workflows.
        </p>

        <a
          href="https://www.linkedin.com/in/himanshurai14/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-gradient-to-r from-[#0077b5]/90 to-[#00a0dc]/90 hover:from-[#0077b5] hover:to-[#00a0dc] text-white font-mono text-xs font-bold transition-all shadow-md active:scale-[0.98] border border-[#0077b5]/20 group shrink-0"
        >
          <svg className="w-4 h-4 fill-white" viewBox="0 0 24 24">
            <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/>
          </svg>
          <span>CONNECT ON LINKEDIN</span>
          <span className="material-symbols-outlined text-[14px] transition-transform group-hover:translate-x-0.5">arrow_forward</span>
        </a>
      </div>

      <div className="flex flex-col gap-2">
        <h5 className="text-[10px] font-bold font-mono text-[#464554] uppercase tracking-[0.2em]">System Specifications</h5>
        <div className="border border-[#1a2235] rounded-xl overflow-hidden bg-[#0d1529]/40">
          {rows.map(({ label, value }, i) => (
            <div
              key={label}
              className={`flex justify-between items-center px-4 py-3 text-[11px] font-mono ${
                i !== rows.length - 1 ? "border-b border-[#1a2235]" : ""
              }`}
            >
              <span className="text-[#464554]">{label}</span>
              <span className={value === "Up to Date" ? "text-[#22c55e]" : "text-[#dae2fd]"}>{value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPanel({ branding, onChangeBranding }: Props) {
  const [tab, setTab] = useState<Tab>("general");
  const { title, sub } = META[tab];
  const isMixer = tab === "mixer";

  return (
    <div className="flex h-full bg-[#070e20]">

      {/* ── Inner left nav (PREFERENCES) ── */}
      <div className="w-[220px] shrink-0 bg-[#0d1529] border-r border-[#2d3449] flex flex-col py-5 px-3">
        <p className="text-[9px] font-bold uppercase tracking-[0.3em] text-[#2d3449] px-3 mb-3">
          Preferences
        </p>

        <div className="flex flex-col gap-0.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all ${
                tab === t.id
                  ? "bg-[#c0c1ff]/10 text-[#c0c1ff] border-l-2 border-[#c0c1ff] pl-[10px]"
                  : "text-[#464554] hover:bg-[#131b2e] hover:text-[#908fa0]"
              }`}
            >
              <span className="material-symbols-outlined shrink-0" style={{ fontSize: 18 }}>{t.icon}</span>
              <span className="text-[12px] font-mono">{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Content area ── */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">

        {/* Title + subtitle — always visible */}
        <div className="px-8 pt-7 pb-5 shrink-0">
          <h2 className="text-[22px] font-bold text-[#dae2fd] leading-tight">{title}</h2>
          {sub && <p className="text-[12px] font-mono text-[#464554] mt-1.5">{sub}</p>}
        </div>

        {/* Scrollable content — except mixer which manages its own height */}
        {isMixer ? (
          <div className="flex-1 min-h-0 overflow-hidden">
            <AudioMixer />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-8 pb-8 min-h-0">
            {tab === "general" && <><BrandingPanel config={branding} onChange={onChangeBranding} /><SlideDetection /></>}
            {tab === "hotkeys" && <HotkeysPanel />}
            {tab === "about"   && <AboutPanel />}
          </div>
        )}
      </div>
    </div>
  );
}
