import { motion, AnimatePresence } from "framer-motion";

interface Props {
  open: boolean;
  onClose: () => void;
}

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

export default function AboutPage({ open, onClose }: Props) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="about-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm"
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.div
            initial={{ scale: 0.93, opacity: 0, y: 8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.93, opacity: 0, y: 8 }}
            transition={{ type: "spring", stiffness: 420, damping: 38 }}
            className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl w-[580px] max-h-[82vh] flex flex-col shadow-2xl overflow-hidden"
            role="dialog"
            aria-label="About EduCast Studio"
            aria-modal="true"
          >
            {/* App info header */}
            <div className="px-6 py-5 border-b border-[var(--color-border)]">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[var(--color-accent)] flex items-center justify-center shrink-0">
                    <svg viewBox="0 0 16 16" fill="white" className="w-5 h-5">
                      <circle cx="8" cy="8" r="6" />
                    </svg>
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[var(--color-text)]">EduCast Studio</h2>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[11px] text-[var(--color-text)]/40">Version 0.1.0</span>
                      <span className="text-[var(--color-border-strong)]">·</span>
                      <span className="text-[11px] text-[var(--color-text)]/40">Tauri v2</span>
                    </div>
                    <p className="text-[11px] text-[var(--color-text)]/40 mt-1">
                      Local-first screen recording for educators. No cloud, no subscriptions.
                    </p>
                  </div>
                </div>
                <button
                  onClick={onClose}
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-[var(--color-text)]/35 hover:bg-[var(--color-border)]/50 hover:text-[var(--color-text)]/70 transition-colors ml-4 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
                  aria-label="Close about page"
                >
                  <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="w-3 h-3">
                    <path d="M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5" />
                  </svg>
                </button>
              </div>
            </div>

            {/* OSS Licenses */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--color-text)]/30 mb-3">
                Open Source Licenses
              </p>
              <div className="flex flex-col gap-1">
                {OSS_LICENSES.map((lib) => (
                  <div
                    key={lib.name}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[var(--color-bg)] hover:bg-[var(--color-border)]/25 transition-colors group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-medium text-[var(--color-text)] truncate">{lib.name}</span>
                      <span className="text-[10px] text-[var(--color-text)]/35 shrink-0">{lib.version}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${LICENSE_STYLES[lib.license] ?? "text-[var(--color-text)]/40 bg-[var(--color-border)]"}`}>
                        {lib.license}
                      </span>
                      <a
                        href={lib.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--color-text)]/25 group-hover:text-[var(--color-accent)] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--color-accent)] rounded"
                        aria-label={`${lib.name} repository`}
                      >
                        <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3">
                          <path d="M2 8L8 2M8 2H4.5M8 2v3.5" />
                        </svg>
                      </a>
                    </div>
                  </div>
                ))}
              </div>

              <p className="mt-4 text-[11px] text-[var(--color-text)]/25 leading-relaxed">
                FFmpeg is distributed under the LGPL-2.1 license. Source code and build instructions are available at{" "}
                <a href="https://ffmpeg.org" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-[var(--color-accent)] transition-colors">ffmpeg.org</a>.
                All other libraries are used in accordance with their respective open source licenses.
              </p>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[var(--color-border)] flex items-center justify-between">
              <span className="text-[11px] text-[var(--color-text)]/25">
                © {new Date().getFullYear()} EduCast Studio Contributors
              </span>
              <button
                onClick={onClose}
                className="px-4 py-1.5 text-xs border border-[var(--color-border)] rounded-xl text-[var(--color-text)]/50 hover:text-[var(--color-text)] hover:border-[var(--color-border-strong)] transition-colors"
              >
                Close
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
