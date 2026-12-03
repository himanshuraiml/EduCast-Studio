import { useState, useEffect } from "react";
import BrandingPanel from "../branding/BrandingPanel";
import HotkeysPanel from "../hotkeys/HotkeysPanel";
import AudioMixer from "../audio/AudioMixer";
import type { BrandingConfig } from "../../types";

const OSS_LICENSES = [
  { name: "React", version: "19.x", license: "MIT", url: "https://github.com/facebook/react" },
  { name: "Tauri", version: "2.x", license: "MIT / Apache-2.0", url: "https://github.com/tauri-apps/tauri" },
  { name: "Zustand", version: "5.x", license: "MIT", url: "https://github.com/pmndrs/zustand" },
  { name: "Framer Motion", version: "12.x", license: "MIT", url: "https://github.com/framer/motion" },
  { name: "Vite", version: "7.x", license: "MIT", url: "https://github.com/vitejs/vite" },
  { name: "Tailwind CSS", version: "3.x", license: "MIT", url: "https://github.com/tailwindlabs/tailwindcss" },
  { name: "TypeScript", version: "5.x", license: "Apache-2.0", url: "https://github.com/microsoft/TypeScript" },
  { name: "tauri-plugin-fs", version: "2.x", license: "MIT / Apache-2.0", url: "https://github.com/tauri-apps/plugins-workspace" },
  { name: "tauri-plugin-shell", version: "2.x", license: "MIT / Apache-2.0", url: "https://github.com/tauri-apps/plugins-workspace" },
  { name: "tauri-plugin-store", version: "2.x", license: "MIT / Apache-2.0", url: "https://github.com/tauri-apps/plugins-workspace" },
  { name: "tauri-plugin-dialog", version: "2.x", license: "MIT / Apache-2.0", url: "https://github.com/tauri-apps/plugins-workspace" },
  { name: "tauri-plugin-updater", version: "2.x", license: "MIT / Apache-2.0", url: "https://github.com/tauri-apps/plugins-workspace" },
  { name: "serde / serde_json", version: "1.x", license: "MIT / Apache-2.0", url: "https://github.com/serde-rs/serde" },
  { name: "tokio", version: "1.x", license: "MIT", url: "https://github.com/tokio-rs/tokio" },
  { name: "reqwest", version: "0.12.x", license: "MIT / Apache-2.0", url: "https://github.com/seanmonstar/reqwest" },
  { name: "futures-util", version: "0.3.x", license: "MIT / Apache-2.0", url: "https://github.com/rust-lang/futures-rs" },
  { name: "FFmpeg (LGPL build)", version: "6.x", license: "LGPL-2.1", url: "https://ffmpeg.org" },
  { name: "Whisper.cpp", version: "latest", license: "MIT", url: "https://github.com/ggerganov/whisper.cpp" },
  { name: "Vitest", version: "3.x", license: "MIT", url: "https://github.com/vitest-dev/vitest" },
  { name: "@testing-library/react", version: "16.x", license: "MIT", url: "https://github.com/testing-library/react-testing-library" },
];

const LICENSE_STYLES: Record<string, string> = {
  "MIT": "text-emerald-400 bg-emerald-400/10",
  "Apache-2.0": "text-blue-400 bg-blue-400/10",
  "MIT / Apache-2.0": "text-indigo-400 bg-indigo-400/10",
  "LGPL-2.1": "text-amber-400 bg-amber-400/10",
};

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
      <h3 className="text-[11px] font-bold uppercase tracking-[0.22em] text-[var(--sel)] mb-4">Slide Change Sensitivity</h3>
      <div className="border border-[var(--ln)] rounded-xl px-5 py-5 bg-[var(--g1)]">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h4 className="text-[13px] font-semibold text-[var(--t0)]">OpenCV Pixel Diff SSIM Threshold</h4>
            <p className="text-[11px] font-mono text-[var(--t2)] mt-1.5 leading-relaxed">
              Adjust the structural similarity index to detect slide transitions.<br />
              Lower values trigger changes more easily.
            </p>
          </div>
          <span className="text-[10px] font-mono font-bold text-[var(--t2)] bg-[var(--g2)] border border-[var(--ln)] px-2.5 py-1 rounded-lg ml-4 shrink-0">
            {ssim}%
          </span>
        </div>
        <input
          type="range" min={0} max={100} value={ssim}
          onChange={(e) => handleChange(Number(e.target.value))}
          className="w-full cursor-pointer accent-[var(--sel)]"
        />
        <div className="flex justify-between mt-2">
          <span className="text-[9px] font-mono text-[var(--t3)]">High Sensitivity (0%)</span>
          <span className="text-[9px] font-mono text-[var(--t3)]">Low Sensitivity (100%)</span>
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
      <div className="bg-[var(--g1)] border border-[var(--ln)] rounded-xl p-6 flex flex-col gap-5 shadow-lg">
        <div className="flex items-center gap-4">
          <img src="/app-icon.png" alt="EduCast Studio" className="w-12 h-12 rounded-xl shadow-lg border border-white/10 shrink-0 object-cover" />
          <div>
            <h4 className="text-base font-bold text-[var(--t0)]">EduCast Studio</h4>
            <p className="text-[11px] font-mono text-[var(--sel)] font-semibold tracking-wider uppercase mt-0.5">Developed by Dr. Himanshu Rai</p>
          </div>
        </div>
        
        <p className="text-[12px] font-mono text-[var(--t2)] leading-relaxed">
          An advanced presentation and recording workstation designed for educators. Powering
          high-performance screen captures, dynamic canvas layouts, and instant transcription workflows.
        </p>

        <a
          href="https://www.linkedin.com/in/himanshurai14/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 py-2 px-4 rounded-[var(--r-md)] bg-[var(--g3)] hover:bg-[var(--g2)] text-[var(--t0)] border border-[var(--ln)] hover:border-[var(--sel-l)] font-[var(--font-mono)] text-xs font-medium transition-colors group shrink-0"
        >
          <svg className="w-4 h-4 fill-white" viewBox="0 0 24 24">
            <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/>
          </svg>
          <span>CONNECT ON LINKEDIN</span>
          <span className="material-symbols-outlined text-[14px] transition-transform group-hover:translate-x-0.5">arrow_forward</span>
        </a>
      </div>

      <div className="flex flex-col gap-2">
        <h5 className="text-[10px] font-bold font-mono text-[var(--t3)] uppercase tracking-[0.2em]">System Specifications</h5>
        <div className="border border-[var(--ln)] rounded-xl overflow-hidden bg-[var(--g1)]">
          {rows.map(({ label, value }, i) => (
            <div
              key={label}
              className={`flex justify-between items-center px-4 py-3 text-[11px] font-mono ${
                i !== rows.length - 1 ? "border-b border-[var(--ln)]" : ""
              }`}
            >
              <span className="text-[var(--t2)]">{label}</span>
              <span className={value === "Up to Date" ? "text-[var(--good)]" : "text-[var(--t0)]"}>{value}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2 mt-4">
        <h5 className="text-[10px] font-bold font-mono text-[var(--t3)] uppercase tracking-[0.2em]">Open Source Licenses</h5>
        <div className="border border-[var(--ln)] rounded-xl overflow-hidden bg-[var(--g1)] flex flex-col max-h-[300px] overflow-y-auto">
          {OSS_LICENSES.map((lib) => (
            <div
              key={lib.name}
              className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[var(--ln)] last:border-b-0 hover:bg-[var(--g2)] transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-mono text-[var(--t0)] truncate">{lib.name}</span>
                <span className="text-[9px] font-mono text-[var(--t3)] shrink-0">{lib.version}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`text-[9px] font-mono px-2 py-0.5 rounded-full font-medium ${LICENSE_STYLES[lib.license] ?? "text-[var(--t2)] bg-[var(--g2)]"}`}>
                  {lib.license}
                </span>
                <a
                  href={lib.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--t2)] hover:text-[var(--sel)] transition-colors"
                  aria-label={`${lib.name} repository`}
                >
                  <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                </a>
              </div>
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
    <div className="flex h-full bg-[var(--g0)]">

      {/* ── Inner left nav (PREFERENCES) ── */}
      <div className="w-[220px] shrink-0 bg-[var(--g1)] border-r border-[var(--ln)] flex flex-col py-5 px-3">
        <p className="text-[9px] font-bold uppercase tracking-[0.3em] text-[var(--t3)] px-3 mb-3">
          Preferences
        </p>

        <div className="flex flex-col gap-0.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all ${
                tab === t.id
                  ? "bg-[var(--sel-w)] text-[var(--sel)] border-l-2 border-[var(--sel)] pl-[10px]"
                  : "text-[var(--t2)] hover:bg-[var(--g2)] hover:text-[var(--t0)]"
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
          <h2 className="text-[22px] font-bold text-[var(--t0)] leading-tight">{title}</h2>
          {sub && <p className="text-[12px] font-mono text-[var(--t2)] mt-1.5">{sub}</p>}
        </div>

        {/* Scrollable content — except mixer which manages its own height */}
        {isMixer ? (
          <div className="flex-1 min-h-0 overflow-y-auto px-8 pb-8">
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
