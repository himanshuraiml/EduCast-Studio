import { useState, useEffect, useCallback } from "react";
import { ipcInvoke } from "../../services/ipc";

const APPS = [
  { id: "keynote",    name: "Keynote",            icon: "slideshow",       platform: "mac" },
  { id: "powerpoint", name: "PowerPoint",          icon: "co_present",      platform: "all" },
  { id: "impress",    name: "LibreOffice Impress", icon: "present_to_all",  platform: "all" },
] as const;

type AppId = (typeof APPS)[number]["id"];

async function invokeSlide(cmd: "slide_next" | "slide_prev", appId: AppId) {
  return ipcInvoke<void>(cmd, { appId });
}

export default function SlideControlPanel() {
  const [selectedApp, setSelectedApp] = useState<AppId>("keynote");
  const [running, setRunning]         = useState<string[]>([]);
  const [flash, setFlash]             = useState<"next" | "prev" | null>(null);
  const [error, setError]             = useState<string | null>(null);
  const [checking, setChecking]       = useState(false);

  const detectApps = useCallback(async () => {
    setChecking(true);
    try {
      const apps = await ipcInvoke<string[]>("detect_presentation_apps");
      setRunning(apps);
      if (apps.length > 0 && !apps.includes(selectedApp)) {
        setSelectedApp(apps[0] as AppId);
      }
    } catch {
      // silently ignore detection errors
    } finally {
      setChecking(false);
    }
  }, [selectedApp]);

  // Detect on mount
  useEffect(() => { detectApps(); }, []);

  // Listen for hotkey-dispatched events
  useEffect(() => {
    const onNext = () => send("next");
    const onPrev = () => send("prev");
    window.addEventListener("slide-next", onNext);
    window.addEventListener("slide-prev", onPrev);
    return () => {
      window.removeEventListener("slide-next", onNext);
      window.removeEventListener("slide-prev", onPrev);
    };
  }, [selectedApp]);

  async function send(dir: "next" | "prev") {
    setError(null);
    setFlash(dir);
    try {
      await invokeSlide(dir === "next" ? "slide_next" : "slide_prev", selectedApp);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      // error 1002 = "osascript is not allowed to send keystrokes" (Accessibility not granted)
      if (
        msg.includes("not authorized") ||
        msg.includes("Accessibility") ||
        msg.includes("not allowed to send") ||
        msg.includes("1002")
      ) {
        setError("accessibility");
      } else {
        setError(msg || "Failed to control slide");
      }
    }
    setTimeout(() => setFlash(null), 250);
  }

  const isRunning = running.includes(selectedApp);
  const appInfo   = APPS.find((a) => a.id === selectedApp)!;

  return (
    <div className="flex flex-col gap-4 animate-fadeIn">

      {/* ── Section label ── */}
      <p className="text-[10px] font-mono font-bold text-[#444444] uppercase tracking-[0.15em]">
        PRESENTATION CONTROL
      </p>

      {/* ── App selector ── */}
      <div className="bg-[#1c1c1c] rounded-xl border border-[#c0c1ff]/10 p-3.5 shadow-md flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-[9px] font-mono text-[#444444] uppercase tracking-wider font-bold">
            APP
          </span>
          <button
            onClick={detectApps}
            disabled={checking}
            className="text-[9px] font-mono text-[#908fa0] hover:text-[#c0c1ff] transition-colors disabled:opacity-40 flex items-center gap-1"
            title="Detect running apps"
          >
            <span
              className={`material-symbols-outlined ${checking ? "animate-spin" : ""}`}
              style={{ fontSize: 12 }}
            >
              refresh
            </span>
            DETECT
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          {APPS.map((a) => {
            const active     = selectedApp === a.id;
            const isDetected = running.includes(a.id);
            return (
              <button
                key={a.id}
                onClick={() => { setSelectedApp(a.id); setError(null); }}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-all ${
                  active
                    ? "bg-[#c0c1ff]/15 border-[#c0c1ff]/40 text-[#c0c1ff]"
                    : "bg-[#252525]/60 border-[#444444]/20 text-[#908fa0] hover:border-[#908fa0]/40 hover:text-[#c7c4d7]"
                }`}
              >
                <span className="material-symbols-outlined shrink-0" style={{ fontSize: 16 }}>
                  {a.icon}
                </span>
                <span className="text-[11px] font-mono flex-1">{a.name}</span>
                {isDetected && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] shrink-0" title="Running" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Slide buttons ── */}
      <div className="bg-[#1c1c1c] rounded-xl border border-[#c0c1ff]/10 p-4 shadow-md flex flex-col gap-3">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="material-symbols-outlined text-[#c0c1ff]" style={{ fontSize: 16 }}>
            {appInfo.icon}
          </span>
          <span className="text-[10px] font-mono text-[#908fa0] uppercase tracking-wider">
            {appInfo.name}
          </span>
          {isRunning ? (
            <span className="ml-auto text-[9px] font-mono text-[#10b981] bg-[#10b981]/10 border border-[#10b981]/25 px-1.5 py-0.5 rounded">
              RUNNING
            </span>
          ) : (
            <span className="ml-auto text-[9px] font-mono text-[#444444] bg-[#252525] border border-[#444444]/20 px-1.5 py-0.5 rounded">
              NOT DETECTED
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => send("prev")}
            className={`flex flex-col items-center justify-center gap-2 py-5 rounded-xl border font-mono text-[10px] uppercase tracking-wider font-bold transition-all duration-150 ${
              flash === "prev"
                ? "bg-[#c0c1ff]/25 border-[#c0c1ff]/60 text-[#c0c1ff] scale-95"
                : "bg-[#252525]/60 border-[#444444]/25 text-[#908fa0] hover:bg-[#c0c1ff]/10 hover:border-[#c0c1ff]/30 hover:text-[#c0c1ff]"
            }`}
            aria-label="Previous slide"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 28 }}>
              arrow_back
            </span>
            <span>PREV</span>
          </button>

          <button
            onClick={() => send("next")}
            className={`flex flex-col items-center justify-center gap-2 py-5 rounded-xl border font-mono text-[10px] uppercase tracking-wider font-bold transition-all duration-150 ${
              flash === "next"
                ? "bg-[#c0c1ff]/25 border-[#c0c1ff]/60 text-[#c0c1ff] scale-95"
                : "bg-[#252525]/60 border-[#444444]/25 text-[#908fa0] hover:bg-[#c0c1ff]/10 hover:border-[#c0c1ff]/30 hover:text-[#c0c1ff]"
            }`}
            aria-label="Next slide"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 28 }}>
              arrow_forward
            </span>
            <span>NEXT</span>
          </button>
        </div>
      </div>

      {/* ── Hotkey hint ── */}
      <div className="bg-[#1c1c1c] rounded-xl border border-[#c0c1ff]/10 p-3.5 shadow-md flex flex-col gap-2">
        <p className="text-[9px] font-mono font-bold text-[#444444] uppercase tracking-widest border-b border-[#444444]/15 pb-1.5">
          HOTKEYS
        </p>
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono text-[#908fa0]">Previous slide</span>
          <div className="flex items-center gap-1">
            <kbd className="text-[9px] font-mono bg-[#252525] border border-[#444444]/40 px-1.5 py-0.5 rounded text-[#dae2fd]">Ctrl</kbd>
            <span className="text-[#444444] text-[9px]">+</span>
            <kbd className="text-[9px] font-mono bg-[#252525] border border-[#444444]/40 px-1.5 py-0.5 rounded text-[#dae2fd]">,</kbd>
          </div>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono text-[#908fa0]">Next slide</span>
          <div className="flex items-center gap-1">
            <kbd className="text-[9px] font-mono bg-[#252525] border border-[#444444]/40 px-1.5 py-0.5 rounded text-[#dae2fd]">Ctrl</kbd>
            <span className="text-[#444444] text-[9px]">+</span>
            <kbd className="text-[9px] font-mono bg-[#252525] border border-[#444444]/40 px-1.5 py-0.5 rounded text-[#dae2fd]">.</kbd>
          </div>
        </div>
      </div>

      {/* ── Error banner ── */}
      {error && (
        <div className="bg-[#ff516a]/5 border border-[#ff516a]/25 rounded-lg px-3 py-2.5 flex flex-col gap-1.5">
          {error === "accessibility" ? (
            <>
              <p className="text-[10px] font-mono text-[#ff516a] font-bold uppercase tracking-wide">
                ACCESSIBILITY PERMISSION REQUIRED
              </p>
              <p className="text-[10px] font-mono text-[#ff516a]/80 leading-relaxed">
                Open System Settings → Privacy &amp; Security → Accessibility and enable EduCast Studio.
              </p>
            </>
          ) : (
            <>
              <p className="text-[10px] font-mono text-[#ff516a] font-bold uppercase tracking-wide">
                COMMAND FAILED
              </p>
              <p className="text-[10px] font-mono text-[#ff516a]/80 leading-relaxed break-all">
                {error}
              </p>
            </>
          )}
          <button
            onClick={() => setError(null)}
            className="self-end text-[9px] font-mono text-[#ff516a]/60 hover:text-[#ff516a] transition-colors"
          >
            DISMISS
          </button>
        </div>
      )}

      {/* ── Usage note ── */}
      <p className="text-[9px] font-mono text-[#444444] leading-relaxed">
        Open your presentation app and start the slideshow, then use the buttons above or hotkeys to advance slides without switching windows.
      </p>
    </div>
  );
}
