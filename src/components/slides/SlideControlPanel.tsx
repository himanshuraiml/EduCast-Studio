import { useState, useEffect, useCallback } from "react";
import { ipcInvoke } from "../../services/ipc";
import { useDevices } from "../../store/useDevices";
import { useSlidesStore } from "../../store/useSlidesStore";
import { useRecording } from "../../store/useRecording";
import { stopStream } from "../../services/capture";
import type { SlideMarker } from "../../types";

const APPS = [
  { id: "keynote",    name: "Keynote",            icon: "slideshow",       platform: "mac" },
  { id: "powerpoint", name: "PowerPoint",          icon: "co_present",      platform: "all" },
  { id: "impress",    name: "LibreOffice Impress", icon: "present_to_all",  platform: "all" },
] as const;

type AppId = (typeof APPS)[number]["id"];

export default function SlideControlPanel() {
  const [selectedApp, setSelectedApp] = useState<AppId>("keynote");
  const [running, setRunning]         = useState<string[]>([]);
  const [flash, setFlash]             = useState<"next" | "prev" | null>(null);
  const [error, setError]             = useState<string | null>(null);
  const [checking, setChecking]       = useState(false);
  const [syncing, setSyncing]         = useState(false);
  const [syncMsg, setSyncMsg]         = useState<string | null>(null);

  const { screenStream, setScreenStream } = useDevices();
  const { slideMarkers, activeSlideIndex, setActiveSlideIndex, addSlideMarker, clearMarkers } = useSlidesStore();
  const { state: recordingState, elapsedMs, addChapter, syncChaptersFromSlides } = useRecording();

  async function toggleCapture() {
    if (screenStream) {
      stopStream(screenStream);
      setScreenStream(null);
    } else {
      const stream = await (await import("../../services/capture")).getScreenStream().catch(() => null);
      if (stream) setScreenStream(stream);
    }
  }

  const detectApps = useCallback(async () => {
    setChecking(true);
    try {
      const apps = await ipcInvoke<string[]>("detect_presentation_apps");
      setRunning(apps);
      if (apps.length > 0 && !apps.includes(selectedApp)) {
        setSelectedApp(apps[0] as AppId);
      }
    } catch {
      // silently ignore
    } finally {
      setChecking(false);
    }
  }, [selectedApp]);

  // Detect on mount, then poll every 5 seconds
  useEffect(() => {
    detectApps();
    const interval = setInterval(detectApps, 5000);
    return () => clearInterval(interval);
  }, []);

  // Hotkey events
  useEffect(() => {
    const onNext = () => send("next");
    const onPrev = () => send("prev");
    window.addEventListener("slide-next", onNext);
    window.addEventListener("slide-prev", onPrev);
    return () => {
      window.removeEventListener("slide-next", onNext);
      window.removeEventListener("slide-prev", onPrev);
    };
  }, [selectedApp, activeSlideIndex, recordingState, elapsedMs, slideMarkers]);

  async function send(dir: "next" | "prev") {
    setError(null);
    setFlash(dir);
    try {
      await ipcInvoke<void>(dir === "next" ? "slide_next" : "slide_prev", { appId: selectedApp });
      
      const newIdx = dir === "next" ? activeSlideIndex + 1 : Math.max(1, activeSlideIndex - 1);
      setActiveSlideIndex(newIdx);

      // If recording, auto-mark chapter transition for this slide
      if (recordingState === "recording" && dir === "next") {
        const slideTitle = slideMarkers.find((s) => s.slideIndex === newIdx)?.title || `Slide ${newIdx}`;
        addChapter({
          id: crypto.randomUUID(),
          timestamp: elapsedMs,
          label: slideTitle,
        });
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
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

  /** Import slide titles from the open presentation and build timeline blocks & chapters */
  async function syncSlidesFromApp() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      let titles = await ipcInvoke<string[]>("get_ppt_slides", { appId: selectedApp }).catch(() => []);
      let activeApp: AppId = selectedApp;

      if (!titles || titles.length === 0) {
        const fallbacks: AppId[] = (["powerpoint", "keynote", "impress"] as AppId[]).filter(
          (a) => a !== selectedApp
        );
        for (const fb of fallbacks) {
          const res = await ipcInvoke<string[]>("get_ppt_slides", { appId: fb }).catch(() => []);
          if (res && res.length > 0) {
            titles = res;
            activeApp = fb;
            setSelectedApp(fb);
            break;
          }
        }
      }

      if (!titles || titles.length === 0) {
        setSyncMsg("No open presentation found in PowerPoint or Keynote.");
        return;
      }
      // Rebuild timeline blocks: each slide gets a 15s slot, laid end-to-end
      clearMarkers();
      const SLOT = 15000; // 15 seconds per slide
      const newMarkers: SlideMarker[] = titles.map((title, idx) => ({
        id: crypto.randomUUID(),
        slideIndex: idx + 1,
        timestamp: idx * SLOT,
        endMs: (idx + 1) * SLOT,
        title: title || `Slide ${idx + 1}`,
      }));

      newMarkers.forEach((m) => {
        addSlideMarker(m.timestamp, m.slideIndex, m.title, m.endMs);
      });

      // Synchronize video chapter markers
      syncChaptersFromSlides(newMarkers);

      setSyncMsg(`✓ Imported ${titles.length} slides & marked chapters from ${APPS.find(a => a.id === activeApp)?.name ?? "Presentation"}`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setSyncMsg(`Error: ${msg}`);
    } finally {
      setSyncing(false);
      setTimeout(() => setSyncMsg(null), 4000);
    }
  }

  const isRunning = running.includes(selectedApp);
  const appInfo   = APPS.find((a) => a.id === selectedApp)!;

  return (
    <div className="flex flex-col gap-4 animate-fadeIn">

      {/* ── Slide Capture Source ── */}
      <p className="text-[10px] font-mono font-bold text-[var(--t3)] uppercase tracking-[0.15em]">
        SLIDE SOURCE CAPTURE
      </p>
      
      <div className="bg-[var(--g1)] rounded-xl border border-[var(--ln)] p-3.5 shadow-md flex items-center justify-between mb-2">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-mono text-[var(--t2)]">Screen / Presentation Window</span>
          <span className={`text-[9px] font-mono font-bold ${screenStream ? "text-[var(--good)]" : "text-[var(--t3)]"}`}>
            {screenStream ? "ACTIVE CAPTURE" : "STANDBY"}
          </span>
        </div>
        <button
          onClick={toggleCapture}
          className={`px-3 py-1.5 rounded-lg border text-[10px] font-mono font-bold transition-all uppercase tracking-wide cursor-pointer ${
            screenStream
              ? "border-[var(--tally)] text-[var(--tally)] bg-[var(--tally-wash)] hover:brightness-110"
              : "border-[var(--sel-l)] text-[var(--sel)] bg-[var(--sel-w)] hover:brightness-110"
          }`}
        >
          {screenStream ? "Stop Capture" : "Start Capture"}
        </button>
      </div>

      {/* ── Presentation Control ── */}
      <p className="text-[10px] font-mono font-bold text-[var(--t3)] uppercase tracking-[0.15em]">
        PRESENTATION CONTROL
      </p>

      {/* App selector */}
      <div className="bg-[var(--g1)] rounded-xl border border-[var(--ln)] p-3.5 shadow-md flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-[9px] font-mono text-[var(--t3)] uppercase tracking-wider font-bold">APP</span>
          <button
            onClick={detectApps}
            disabled={checking}
            className="text-[9px] font-mono text-[var(--t2)] hover:text-[var(--sel)] transition-colors disabled:opacity-40 flex items-center gap-1"
            title="Re-detect running apps"
          >
            <span className={`material-symbols-outlined ${checking ? "animate-spin" : ""}`} style={{ fontSize: 12 }}>refresh</span>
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
                onClick={() => { setSelectedApp(a.id); setError(null); setSyncMsg(null); }}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-all ${
                  active
                    ? "bg-[var(--sel-w)] border-[var(--sel)] text-[var(--sel)]"
                    : "bg-[var(--g2)] border-[var(--ln)] text-[var(--t2)] hover:border-[var(--ln2)] hover:text-[var(--t0)]"
                }`}
              >
                <span className="material-symbols-outlined shrink-0" style={{ fontSize: 16 }}>{a.icon}</span>
                <span className="text-[11px] font-mono flex-1">{a.name}</span>
                {isDetected && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--good)] shrink-0 animate-pulse" title="Running" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Slide control buttons */}
      <div className="bg-[var(--g1)] rounded-xl border border-[var(--ln)] p-4 shadow-md flex flex-col gap-3">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="material-symbols-outlined text-[var(--sel)]" style={{ fontSize: 16 }}>{appInfo.icon}</span>
          <span className="text-[10px] font-mono text-[var(--t2)] uppercase tracking-wider">{appInfo.name}</span>
          {isRunning ? (
            <span className="ml-auto text-[9px] font-mono text-[var(--good)] bg-[var(--good-wash)] border border-[var(--good)] px-1.5 py-0.5 rounded flex items-center gap-1">
              <span className="w-1 h-1 rounded-full bg-[var(--good)] animate-pulse" />
              RUNNING
            </span>
          ) : (
            <span className="ml-auto text-[9px] font-mono text-[var(--t3)] bg-[var(--g2)] border border-[var(--ln)] px-1.5 py-0.5 rounded">
              NOT DETECTED
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => send("prev")}
            className={`flex flex-col items-center justify-center gap-2 py-5 rounded-xl border font-mono text-[10px] uppercase tracking-wider font-bold transition-all duration-150 ${
              flash === "prev"
                ? "bg-[var(--sel-w)] border-[var(--sel)] text-[var(--sel)] scale-95"
                : "bg-[var(--g2)] border-[var(--ln)] text-[var(--t2)] hover:bg-[var(--sel-w)] hover:border-[var(--sel-l)] hover:text-[var(--sel)]"
            }`}
            aria-label="Previous slide"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 28 }}>arrow_back</span>
            <span>PREV</span>
          </button>

          <button
            onClick={() => send("next")}
            className={`flex flex-col items-center justify-center gap-2 py-5 rounded-xl border font-mono text-[10px] uppercase tracking-wider font-bold transition-all duration-150 ${
              flash === "next"
                ? "bg-[var(--sel-w)] border-[var(--sel)] text-[var(--sel)] scale-95"
                : "bg-[var(--g2)] border-[var(--ln)] text-[var(--t2)] hover:bg-[var(--sel-w)] hover:border-[var(--sel-l)] hover:text-[var(--sel)]"
            }`}
            aria-label="Next slide"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 28 }}>arrow_forward</span>
            <span>NEXT</span>
          </button>
        </div>
      </div>

      {/* ── Sync slides from app → timeline ── */}
      <div className="bg-[var(--g1)] rounded-xl border border-[var(--armed)]/25 p-3.5 shadow-md flex flex-col gap-2">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span className="material-symbols-outlined text-[var(--armed)] text-[16px]">sync</span>
          <span className="text-[10px] font-mono font-bold text-[var(--armed)] uppercase tracking-wider">
            TIMELINE SYNC
          </span>
        </div>
        <p className="text-[9px] font-mono text-[var(--t2)] leading-relaxed">
          Import slide titles from your open presentation and auto-create timeline blocks (15s each).
        </p>
        <button
          onClick={syncSlidesFromApp}
          disabled={syncing || !isRunning}
          className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-[10px] font-mono font-bold uppercase tracking-wide transition-all ${
            isRunning
              ? "border-[var(--armed)] text-[var(--armed)] bg-[var(--armed)]/10 hover:bg-[var(--armed)]/20 cursor-pointer"
              : "border-[var(--ln)] text-[var(--t3)] bg-[var(--g2)] cursor-not-allowed opacity-50"
          }`}
          title={isRunning ? "Import slides from open presentation" : `${appInfo.name} must be running to sync`}
        >
          <span className={`material-symbols-outlined text-[14px] ${syncing ? "animate-spin" : ""}`}>
            {syncing ? "progress_activity" : "download"}
          </span>
          {syncing ? "Importing…" : `Import from ${appInfo.name}`}
        </button>
        {syncMsg && (
          <p className={`text-[9px] font-mono leading-relaxed ${syncMsg.startsWith("✓") ? "text-[var(--good)]" : "text-[var(--tally)]"}`}>
            {syncMsg}
          </p>
        )}
      </div>

      {/* ── Hotkey hint ── */}
      <div className="bg-[var(--g1)] rounded-xl border border-[var(--ln)] p-3.5 shadow-md flex flex-col gap-2">
        <p className="text-[9px] font-mono font-bold text-[var(--t3)] uppercase tracking-widest border-b border-[var(--ln)] pb-1.5">
          HOTKEYS
        </p>
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono text-[var(--t2)]">Previous slide</span>
          <div className="flex items-center gap-1">
            <kbd className="text-[9px] font-mono bg-[var(--g2)] border border-[var(--ln)] px-1.5 py-0.5 rounded text-[var(--t0)]">Ctrl</kbd>
            <span className="text-[var(--t3)] text-[9px]">+</span>
            <kbd className="text-[9px] font-mono bg-[var(--g2)] border border-[var(--ln)] px-1.5 py-0.5 rounded text-[var(--t0)]">,</kbd>
          </div>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono text-[var(--t2)]">Next slide</span>
          <div className="flex items-center gap-1">
            <kbd className="text-[9px] font-mono bg-[var(--g2)] border border-[var(--ln)] px-1.5 py-0.5 rounded text-[var(--t0)]">Ctrl</kbd>
            <span className="text-[var(--t3)] text-[9px]">+</span>
            <kbd className="text-[9px] font-mono bg-[var(--g2)] border border-[var(--ln)] px-1.5 py-0.5 rounded text-[var(--t0)]">.</kbd>
          </div>
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="bg-[var(--tally-wash)] border border-[var(--tally)] rounded-lg px-3 py-2.5 flex flex-col gap-1.5">
          {error === "accessibility" ? (
            <>
              <p className="text-[10px] font-mono text-[var(--tally)] font-bold uppercase tracking-wide">
                ACCESSIBILITY PERMISSION REQUIRED
              </p>
              <p className="text-[10px] font-mono text-[var(--tally)] leading-relaxed">
                Open System Settings → Privacy &amp; Security → Accessibility and enable EduCast Studio.
              </p>
            </>
          ) : (
            <>
              <p className="text-[10px] font-mono text-[var(--tally)] font-bold uppercase tracking-wide">COMMAND FAILED</p>
              <p className="text-[10px] font-mono text-[var(--tally)] leading-relaxed break-all">{error}</p>
            </>
          )}
          <button onClick={() => setError(null)} className="self-end text-[9px] font-mono text-[var(--tally)] hover:underline transition-colors">DISMISS</button>
        </div>
      )}

      <p className="text-[9px] font-mono text-[var(--t3)] leading-relaxed">
        Open your presentation app and start the slideshow, then use the buttons above or hotkeys to advance slides without switching windows.
      </p>
    </div>
  );
}
