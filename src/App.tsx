import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import PreviewCanvas from "./components/preview/PreviewCanvas";
import type { CameraShape } from "./components/preview/PreviewCanvas";
import LayoutSwitcher from "./components/layout/LayoutSwitcher";
import Timeline from "./components/timeline/Timeline";
import Teleprompter from "./components/teleprompter/Teleprompter";
import TeleprompterPage from "./components/teleprompter/TeleprompterPage";
import ExportModal from "./components/export/ExportModal";
import TelemetryBanner from "./components/telemetry/TelemetryBanner";
import AboutPage from "./components/about/AboutPage";
import { useHotkeys } from "./hooks/useHotkeys";
import { useVirtualBackground } from "./hooks/useVirtualBackground";
import { useVirtualBgStore } from "./store/useVirtualBgStore";
import SettingsPanel from "./components/settings/SettingsPanel";
import SourcesPanel from "./components/sources/SourcesPanel";
import CameraSwitcherBar from "./components/sources/CameraSwitcherBar";
import SlideControlPanel from "./components/slides/SlideControlPanel";
import DrawingCanvas from "./components/drawing/DrawingCanvas";
import { useDrawing } from "./store/useDrawing";
import { useRecording } from "./store/useRecording";
import { useTheme } from "./store/useTheme";
import { useCaptions } from "./store/useCaptions";
import { useDevices } from "./store/useDevices";
import {
  enumerateDevices,
  getCameraStream,
  getMicStream,
  stopStream,
} from "./services/capture";
import {
  startRecording as startRecordingService,
  pauseRecording as pauseRecordingService,
  resumeRecording as resumeRecordingService,
  stopRecording as stopRecordingService,
} from "./services/recording";
import { startCaptionPipeline, stopCaptionPipeline } from "./captions/captionPipeline";
import type { BrandingConfig } from "./types";

type LeftTab = "sources" | "performance" | "teleprompter" | "slides" | "settings";

const DEFAULT_BRANDING: BrandingConfig = {
  watermarkAnchor: "bottom-right",
  watermarkOpacity: 0.8,
  lowerThirdStyle: "minimal",
  lowerThirdVisible: false,
};

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return `${String(h).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

const LEFT_TABS: Array<{ id: LeftTab; label: string; icon: string }> = [
  { id: "sources",      label: "Sources",      icon: "video_library" },
  { id: "performance",  label: "Performance",  icon: "speed"         },
  { id: "teleprompter", label: "Teleprompter", icon: "description"   },
  { id: "slides",       label: "Slides",       icon: "co_present"    },
  { id: "settings",     label: "Settings",     icon: "settings"      },
];

function AudioLevelMeter({ stream }: { stream: MediaStream | null }) {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) {
      setLevel(0);
      return;
    }

    let audioCtx: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let analyser: AnalyserNode | null = null;
    let animationFrameId: number;

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      audioCtx = new AudioCtx();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      
      source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const updateLevel = () => {
        if (!analyser) return;
        analyser.getByteFrequencyData(dataArray);
        
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const average = sum / bufferLength;
        const normalized = average / 255;
        
        setLevel(normalized);
        animationFrameId = requestAnimationFrame(updateLevel);
      };

      updateLevel();
    } catch (e) {
      console.error("Failed to initialize audio level meter:", e);
    }

    return () => {
      cancelAnimationFrame(animationFrameId);
      if (source) source.disconnect();
      if (analyser) analyser.disconnect();
      if (audioCtx && audioCtx.state !== "closed") {
        audioCtx.close();
      }
    };
  }, [stream]);

  const leftLevel = Math.min(100, Math.round(level * 100 * 1.2));
  const rightLevel = Math.min(100, Math.round(level * 100 * 1.05 + (level > 0.05 ? Math.sin(Date.now() / 100) * 3 : 0)));

  const getBandStyles = (pct: number) => {
    const normal = Math.min(pct, 75);
    const warning = pct > 75 ? Math.min(pct - 75, 15) : 0;
    const peak = pct > 90 ? Math.min(pct - 90, 10) : 0;
    return { normal, warning, peak };
  };

  const leftBands = getBandStyles(leftLevel);
  const rightBands = getBandStyles(rightLevel);

  return (
    <div className="flex items-center gap-2 bg-[#252525] rounded-lg px-2.5 py-1.5 border border-[#444444]/30 shrink-0">
      <span className="material-symbols-outlined text-[#908fa0]" style={{ fontSize: 18 }}>mic</span>
      <div className="flex flex-col gap-[3px] w-24">
        <div className="h-1 bg-[#2e2e2e] rounded-full overflow-hidden flex">
          <div className="h-full bg-gradient-to-r from-[#6366f1] to-[#06b6d4] transition-all duration-75" style={{ width: `${leftBands.normal}%` }} />
          <div className="h-full bg-[#fbbf24] transition-all duration-75" style={{ width: `${leftBands.warning}%` }} />
          <div className="h-full bg-[#ff516a] transition-all duration-75" style={{ width: `${leftBands.peak}%` }} />
        </div>
        <div className="h-1 bg-[#2e2e2e] rounded-full overflow-hidden flex">
          <div className="h-full bg-gradient-to-r from-[#6366f1] to-[#06b6d4] transition-all duration-75" style={{ width: `${rightBands.normal}%` }} />
          <div className="h-full bg-[#fbbf24] transition-all duration-75" style={{ width: `${rightBands.warning}%` }} />
          <div className="h-full bg-[#ff516a] transition-all duration-75" style={{ width: `${rightBands.peak}%` }} />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  useHotkeys();

  const { state, setState, elapsedMs, sessionId, setElapsed, setSessionId } = useRecording();
  const {
    captionsEnabled, setCaptionsEnabled,
    captionBackend,
    teleprompter, setTeleprompter,
    setScriptText, scriptText,
    lines,
  } = useCaptions();
  const {
    selectedCameraId, selectedMicId,
    cameraStream, micStream,
    setCameras, setMicrophones,
    setSelectedCamera, setSelectedMic,
    setCameraStream, setMicStream,
  } = useDevices();

  const canvasStreamRef = useRef<MediaStream | null>(null);

  const vbConfig = useVirtualBgStore();
  const processedCameraStream = useVirtualBackground(cameraStream, vbConfig);

  const { enabled: drawingEnabled, toggle: toggleDrawing } = useDrawing();
  const { preference, setPreference } = useTheme();

  // Apply data-theme attribute to <html> and follow system changes
  useEffect(() => {
    const apply = (dark: boolean) =>
      document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");

    if (preference === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      apply(mq.matches);
      const onChange = (e: MediaQueryListEvent) => apply(e.matches);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    apply(preference === "dark");
  }, [preference]);

  const [branding, setBranding]         = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [cameraShape, setCameraShape]   = useState<CameraShape>("square");
  const [portraitBlur, setPortraitBlur] = useState(false);
  const [cameraFrame, setCameraFrame]   = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [aboutOpen, setAboutOpen]   = useState(false);
  const [leftTab, setLeftTab]           = useState<LeftTab>("sources");
  const [updateBanner, setUpdateBanner] = useState(false);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [fps, setFps]     = useState(0);
  const [memPct, setMemPct] = useState<number | null>(null);

  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let rafId: number;
    const tick = (now: number) => {
      frames++;
      if (now - last >= 1000) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    const read = () => {
      const mem = (performance as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
      if (mem) setMemPct(Math.round((mem.usedJSHeapSize / mem.jsHeapSizeLimit) * 100));
    };
    read();
    const id = setInterval(read, 2000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    enumerateDevices().then(({ cameras, microphones }) => {
      setCameras(cameras);
      setMicrophones(microphones);
      if (cameras[0]) setSelectedCamera(cameras[0].deviceId);
      if (microphones[0]) setSelectedMic(microphones[0].deviceId);
      if (cameras.length === 0 && microphones.length === 0) {
        setPermissionError("Camera & microphone access denied. Open System Preferences → Privacy & Security to grant access, then restart.");
      }
    }).catch((e) => {
      console.error(e);
      setPermissionError("Could not access camera/microphone. Check System Preferences → Privacy & Security.");
    });
  }, [setCameras, setMicrophones, setSelectedCamera, setSelectedMic]);

  useEffect(() => {
    if (!selectedCameraId) return;
    let mounted = true;
    getCameraStream(selectedCameraId).then((stream) => {
      if (!mounted) { stopStream(stream); return; }
      stopStream(cameraStream);
      setCameraStream(stream);
    }).catch(console.error);
    return () => { mounted = false; };
  }, [selectedCameraId]);

  useEffect(() => {
    if (!selectedMicId) { setMicStream(null); return; }
    let mounted = true;
    getMicStream(selectedMicId).then((stream) => {
      if (!mounted) { stopStream(stream); return; }
      stopStream(micStream);
      setMicStream(stream);
    }).catch(console.error);
    return () => { mounted = false; };
  }, [selectedMicId]);

  const toggleRecording = useCallback(async () => {
    if (state === "idle") {
      const sid = crypto.randomUUID();
      setSessionId(sid);
      const tracks: MediaStreamTrack[] = [];
      canvasStreamRef.current?.getTracks().forEach((t) => tracks.push(t));
      micStream?.getAudioTracks().forEach((t) => tracks.push(t));
      const composite = new MediaStream(tracks);
      await startRecordingService(composite, sid, { onElapsed: setElapsed });
      setState("recording");
    } else if (state === "recording") {
      await pauseRecordingService();
      setState("paused");
    } else {
      await resumeRecordingService();
      setState("recording");
    }
  }, [state, setState, micStream, setSessionId, setElapsed]);

  const handleStopRecording = useCallback(async () => {
    if (state === "idle") return;
    await stopRecordingService(sessionId ?? "session");
    setState("idle");
    setElapsed(0);
    setSessionId(null);
  }, [state, sessionId, setState, setElapsed, setSessionId]);

  useEffect(() => {
    const handleToggleEvent = () => {
      toggleRecording().catch(console.error);
    };
    window.addEventListener("toggle-recording", handleToggleEvent);
    return () => window.removeEventListener("toggle-recording", handleToggleEvent);
  }, [toggleRecording]);

  const handleCaptionsToggle = useCallback(async () => {
    if (!captionsEnabled) {
      setCaptionsEnabled(true);
      await startCaptionPipeline("tiny.en", selectedMicId ?? undefined);
    } else {
      setCaptionsEnabled(false);
      await stopCaptionPipeline();
    }
  }, [captionsEnabled, selectedMicId, setCaptionsEnabled]);

  useEffect(() => {
    const handler = () => { handleCaptionsToggle().catch(console.error); };
    window.addEventListener("toggle-captions", handler);
    return () => window.removeEventListener("toggle-captions", handler);
  }, [handleCaptionsToggle]);

  const isRecording = state === "recording";
  const isPaused    = state === "paused";

  return (
    <div className="flex flex-col h-screen overflow-hidden select-none bg-[#0d0d0d] text-[#dae2fd] font-sans">

      {/* ── Update banner ── */}
      <AnimatePresence>
        {updateBanner && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="bg-[#c0c1ff]/10 border-b border-[#c0c1ff]/20 px-5 py-2 flex items-center justify-between shrink-0"
          >
            <span className="text-sm text-[#c0c1ff] font-medium">A new version is available.</span>
            <button onClick={() => setUpdateBanner(false)} className="text-[#908fa0] hover:text-[#dae2fd] transition-colors text-base">✕</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Permission error banner ── */}
      <AnimatePresence>
        {permissionError && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="bg-[#fbbf24]/10 border-b border-[#fbbf24]/20 px-5 py-2 flex items-center justify-between shrink-0"
          >
            <span className="text-sm text-[#fbbf24]">{permissionError}</span>
            <button onClick={() => setPermissionError(null)} className="ml-4 text-[#fbbf24]/60 hover:text-[#fbbf24] transition-colors">✕</button>
          </motion.div>
        )}
      </AnimatePresence>


      {/* ════════════ HEADER ════════════ */}
      <header className="relative z-50 h-16 bg-[#1c1c1c]/80 backdrop-blur-md border-b border-[#444444]/30 flex items-center justify-between px-6 shrink-0">

        {/* Left: logo + transport controls + audio meter */}
        <div className="flex items-center gap-5">

          {/* Logo */}
          <h1 className="text-[15px] font-bold tracking-tight whitespace-nowrap shrink-0">
            <span className="text-[#c0c1ff]">EduCast</span>{" "}
            <span className="text-[#dae2fd]">Studio</span>
          </h1>

          <div className="h-7 w-px bg-[#444444]/50" />

          {/* Transport controls pill */}
          <div className="flex items-center gap-1.5 bg-[#2e2e2e] rounded-full px-4 py-1.5 border border-[#444444]/20 shadow-sm">

            {/* Record / resume button */}
            <button
              onClick={toggleRecording}
              title={state === "idle" ? "Start recording" : isRecording ? "Pause" : "Resume"}
              className="relative w-9 h-9 flex items-center justify-center rounded-full bg-[#252525] hover:bg-[#2e2e2e]/60 border border-[#444444]/50 transition-colors group shrink-0"
              aria-label={state === "idle" ? "Start recording" : isRecording ? "Pause recording" : "Resume recording"}
            >
              {isRecording && (
                <div className="absolute inset-0 rounded-full pulse-ring bg-[#ff516a]/20 pointer-events-none" />
              )}
              <div className={`w-3 h-3 rounded-full transition-colors ${
                isRecording ? "bg-[#ff516a]" : isPaused ? "bg-[#fbbf24]" : "bg-[#ff516a]"
              }`} />
            </button>

            {/* Pause / play icon (redundant control for clarity) */}
            <button
              onClick={toggleRecording}
              disabled={state === "idle"}
              className="w-9 h-9 flex items-center justify-center rounded-full text-[#908fa0] hover:text-[#dae2fd] hover:bg-[#2e2e2e]/50 transition-colors disabled:opacity-30"
              aria-label={isPaused ? "Resume" : "Pause"}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                {isPaused ? "play_arrow" : "pause"}
              </span>
            </button>

            {/* Stop */}
            <button
              onClick={handleStopRecording}
              disabled={state === "idle"}
              className="w-9 h-9 flex items-center justify-center rounded-full text-[#908fa0] hover:text-[#dae2fd] hover:bg-[#2e2e2e]/50 transition-colors disabled:opacity-30"
              aria-label="Stop recording"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 20 }}>stop</span>
            </button>

            {/* Elapsed timer */}
            {state !== "idle" && (
              <div className={`flex items-center gap-1.5 ml-2 font-mono text-xs tabular-nums shrink-0 ${
                isRecording ? "text-[#ff516a]" : "text-[#fbbf24]"
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isRecording ? "bg-[#ff516a] animate-pulse" : "bg-[#fbbf24]"
                }`} />
                {formatMs(elapsedMs)}
              </div>
            )}
          </div>

          {/* Dynamic Audio level meter */}
          <AudioLevelMeter stream={micStream} />
        </div>

        {/* Right: layout switcher + action buttons */}
        <div className="flex items-center gap-3">
          <LayoutSwitcher />

          {/* Draw / annotate toggle */}
          <button
            onClick={toggleDrawing}
            title={drawingEnabled ? "Exit drawing mode" : "Draw on screen (annotate slides or whiteboard)"}
            className={`w-9 h-9 flex items-center justify-center rounded-full transition-all ${
              drawingEnabled
                ? "bg-[#c0c1ff]/20 text-[#c0c1ff] ring-1 ring-[#c0c1ff]/40"
                : "text-[#908fa0] hover:bg-[#2e2e2e]/50 hover:text-[#dae2fd]"
            }`}
            aria-pressed={drawingEnabled}
            aria-label="Toggle drawing mode"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
              {drawingEnabled ? "edit_off" : "draw"}
            </span>
          </button>

          <div className="flex items-center gap-1">
            <button
              className="w-9 h-9 flex items-center justify-center rounded-full text-[#908fa0] hover:bg-[#2e2e2e]/50 hover:text-[#dae2fd] transition-colors"
              aria-label="Performance monitor"
              onClick={() => setLeftTab("performance")}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 20 }}>monitor_heart</span>
            </button>
          </div>

          {/* Theme picker */}
          <div className="flex items-center gap-0.5 bg-[#252525] rounded-lg p-0.5 border border-[#444444]/30">
            {(["dark", "light", "system"] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPreference(p)}
                title={p === "dark" ? "Dark theme" : p === "light" ? "Light theme" : "System preference"}
                aria-label={p}
                className={`w-7 h-7 flex items-center justify-center rounded-md transition-all ${
                  preference === p
                    ? "bg-[#c0c1ff]/20 text-[#c0c1ff]"
                    : "text-[#444444] hover:text-[#908fa0]"
                }`}
              >
                {p === "dark" && (
                  <svg viewBox="0 0 16 16" fill="currentColor" className="w-3.5 h-3.5">
                    <path d="M8 1a7 7 0 100 14A7 7 0 008 1zm0 1.5A5.5 5.5 0 118 13.5V2.5z"/>
                  </svg>
                )}
                {p === "light" && (
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="w-3.5 h-3.5">
                    <circle cx="8" cy="8" r="2.5"/>
                    <path d="M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3.05 3.05l1.06 1.06M11.89 11.89l1.06 1.06M12.95 3.05l-1.06 1.06M4.11 11.89l-1.06 1.06"/>
                  </svg>
                )}
                {p === "system" && (
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="w-3.5 h-3.5">
                    <rect x="1" y="2" width="14" height="9" rx="1.5"/>
                    <path d="M5 15h6M8 11v4"/>
                  </svg>
                )}
              </button>
            ))}
          </div>

          <motion.button
            whileTap={{ scale: 0.97 }}
            onClick={() => setExportOpen(true)}
            className="ml-1 bg-[#c0c1ff] hover:bg-[#a0a3ff] text-[#1000a9] font-semibold text-xs px-5 py-2 rounded-lg transition-colors shadow-[0_0_16px_rgba(192,193,255,0.15)]"
            aria-label="Export recording"
          >
            Export
          </motion.button>
        </div>
      </header>

      {/* ════════════ MAIN LAYOUT ════════════ */}
      <div className="flex flex-1 overflow-hidden">

        {/* ── Left sidebar nav ── */}
        <nav className="w-[280px] shrink-0 flex flex-col bg-[#121212]/90 backdrop-blur-xl border-r border-[#444444]/20 h-full z-40">

          {/* Tab navigation */}
          <div className="pt-4 px-2 flex flex-col gap-0.5 shrink-0">
            {LEFT_TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setLeftTab(tab.id)}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-all text-left ${
                  leftTab === tab.id
                    ? "text-[#c0c1ff] border-r-2 border-[#c0c1ff] bg-[#c0c1ff]/10"
                    : "text-[#908fa0] hover:bg-[#2e2e2e]/40 hover:text-[#c7c4d7]"
                }`}
                aria-current={leftTab === tab.id ? "page" : undefined}
              >
                <span className="material-symbols-outlined shrink-0" style={{ fontSize: 20 }}>{tab.icon}</span>
                <span className="text-[12px] font-mono font-medium uppercase tracking-wide">{tab.label}</span>
              </button>
            ))}
          </div>

          {/* Tab content area */}
          <div className="flex-1 overflow-y-auto px-4 py-4 min-h-0">


            {/* ── PERFORMANCE ── */}
            {leftTab === "performance" && (
              <div className="flex flex-col gap-4 animate-fadeIn">
                <p className="text-[10px] font-mono font-bold text-[#444444] uppercase tracking-[0.15em]">CORE DIAGNOSTICS</p>
                
                <div className="bg-[#1c1c1c] rounded-xl border border-[#c0c1ff]/10 p-4 shadow-md flex flex-col gap-4">
                  
                  {/* Frame Rate Indicator */}
                  <div className="flex justify-between items-center bg-[#1c1c1c]/40 p-2.5 rounded-lg border border-[#444444]/15">
                    <div className="flex flex-col">
                      <span className="text-[9px] font-mono text-[#444444] uppercase tracking-wider">FRAME RENDER RATE</span>
                      <span className="text-[11px] font-mono font-semibold text-[#dae2fd]">Compositing Loop</span>
                    </div>
                    <span className={`text-[11px] font-mono font-bold px-2.5 py-1 rounded border shadow-sm ${
                      fps > 0 && fps < 24 ? "bg-[#ff516a]/15 text-[#ff516a] border-[#ff516a]/30" :
                      fps > 0 && fps < 45 ? "bg-[#fbbf24]/15 text-[#fbbf24] border-[#fbbf24]/30" :
                      "bg-[#06b6d4]/15 text-[#06b6d4] border-[#06b6d4]/30"
                    }`}>
                      {fps > 0 ? `${fps} FPS` : "— FPS"}
                    </span>
                  </div>

                  {/* JS Heap Memory */}
                  <div>
                    <div className="flex justify-between text-[10px] font-mono mb-1.5">
                      <span className="text-[#908fa0] uppercase tracking-wide">JS HEAP MEMORY</span>
                      <span className={`font-semibold ${memPct !== null && memPct > 85 ? "text-[#ff516a]" : "text-[#dae2fd]"}`}>
                        {memPct !== null ? `${memPct}%` : "N/A"}
                      </span>
                    </div>
                    <div className="h-1.5 bg-[#1c1c1c] rounded-full overflow-hidden p-[1px] border border-[#444444]/10">
                      <div className="h-full bg-gradient-to-r from-[#c0c1ff] to-[#06b6d4] rounded-full shadow-[0_0_8px_rgba(6,182,212,0.4)] transition-all duration-700" style={{ width: `${memPct ?? 0}%` }} />
                    </div>
                  </div>

                  {/* Render pipeline status */}
                  <div>
                    <div className="flex justify-between text-[10px] font-mono mb-1.5">
                      <span className="text-[#908fa0] uppercase tracking-wide">RENDER PIPELINE</span>
                      <span className="text-[#dae2fd] font-semibold">{isRecording ? "ACTIVE" : "IDLE"}</span>
                    </div>
                    <div className="h-1.5 bg-[#1c1c1c] rounded-full overflow-hidden p-[1px] border border-[#444444]/10">
                      <div className={`h-full rounded-full transition-all duration-700 ${isRecording ? "bg-gradient-to-r from-[#ff516a] to-[#fbbf24] w-full" : "bg-[#2e2e2e] w-[8%]"}`} />
                    </div>
                  </div>
                </div>

                {/* Health indicator bar */}
                {(() => {
                  const warn = (fps > 0 && fps < 24) || (memPct !== null && memPct > 85);
                  const caution = (fps > 0 && fps < 45) || (memPct !== null && memPct > 70);
                  return warn ? (
                    <div className="bg-[#ff516a]/5 border border-[#ff516a]/25 rounded-lg px-3 py-2 flex items-center gap-2.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#ff516a] animate-pulse shrink-0" />
                      <p className="text-[10px] font-mono text-[#ff516a] tracking-wide">PERFORMANCE DEGRADED • CHECK SYSTEM LOAD</p>
                    </div>
                  ) : caution ? (
                    <div className="bg-[#fbbf24]/5 border border-[#fbbf24]/25 rounded-lg px-3 py-2 flex items-center gap-2.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#fbbf24] animate-pulse shrink-0" />
                      <p className="text-[10px] font-mono text-[#fbbf24] tracking-wide">SYSTEM UNDER LOAD • MONITOR CLOSELY</p>
                    </div>
                  ) : (
                    <div className="bg-[#10b981]/5 border border-[#10b981]/25 rounded-lg px-3 py-2 flex items-center gap-2.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] animate-pulse shrink-0" />
                      <p className="text-[10px] font-mono text-[#10b981] tracking-wide">SYSTEM HEALTHY • PIPELINE NORMAL</p>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* ── CAMERA FEED STYLE (always visible under performance) ── */}
            {leftTab === "performance" && (
              <div className="flex flex-col gap-3 mt-2 animate-fadeIn">
                <p className="text-[10px] font-mono font-bold text-[#444444] uppercase tracking-[0.15em]">Camera Feed Style</p>

                <div className="bg-[#1c1c1c] rounded-xl border border-[#c0c1ff]/10 p-4 shadow-md flex flex-col gap-4">

                  {/* Shape picker */}
                  <div className="flex flex-col gap-2">
                    <span className="text-[9px] font-mono text-[#444444] uppercase tracking-wider font-bold">SHAPE</span>
                    <div className="flex gap-2">
                      {(["square", "circle"] as const).map((shape) => (
                        <button
                          key={shape}
                          onClick={() => setCameraShape(shape)}
                          className={`flex-1 flex flex-col items-center gap-1.5 py-3 rounded-xl border transition-all ${
                            cameraShape === shape
                              ? "bg-[#c0c1ff]/15 border-[#c0c1ff]/40 text-[#c0c1ff]"
                              : "bg-[#1c1c1c] border-[#444444]/25 text-[#908fa0] hover:border-[#908fa0]/40 hover:text-[#c7c4d7]"
                          }`}
                          aria-pressed={cameraShape === shape}
                        >
                          {shape === "square" ? (
                            <div className={`w-7 h-7 rounded-md border-2 ${cameraShape === shape ? "border-[#c0c1ff]" : "border-[#444444]"}`} />
                          ) : (
                            <div className={`w-7 h-7 rounded-full border-2 ${cameraShape === shape ? "border-[#c0c1ff]" : "border-[#444444]"}`} />
                          )}
                          <span className="text-[9px] font-mono font-bold uppercase">{shape}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Frame / border toggle */}
                  <div className="flex items-center justify-between">
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-[#dae2fd]">Camera Frame Border</span>
                      <span className="text-[10px] text-[#908fa0] mt-0.5">Accent ring around video feed</span>
                    </div>
                    <button
                      onClick={() => setCameraFrame((v) => !v)}
                      className={`w-10 h-6 rounded-full p-0.5 transition-colors duration-300 focus:outline-none shrink-0 ${
                        cameraFrame ? "bg-[#c0c1ff]" : "bg-[#2e2e2e]"
                      }`}
                      aria-pressed={cameraFrame}
                    >
                      <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform duration-300 ${
                        cameraFrame ? "translate-x-4" : "translate-x-0"
                      }`} />
                    </button>
                  </div>

                  {/* Background blur toggle */}
                  <div className="flex items-center justify-between border-t border-[#444444]/15 pt-3">
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-[#dae2fd]">Background Blur</span>
                      <span className="text-[10px] text-[#908fa0] mt-0.5">Spotlight face, blur clutter</span>
                    </div>
                    <button
                      onClick={() => setPortraitBlur((v) => !v)}
                      className={`w-10 h-6 rounded-full p-0.5 transition-colors duration-300 focus:outline-none shrink-0 ${
                        portraitBlur ? "bg-[#c0c1ff]" : "bg-[#2e2e2e]"
                      }`}
                      aria-pressed={portraitBlur}
                    >
                      <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform duration-300 ${
                        portraitBlur ? "translate-x-4" : "translate-x-0"
                      }`} />
                    </button>
                  </div>

                </div>
              </div>
            )}

            {/* ── SLIDE CONTROL ── */}
            {leftTab === "slides" && <SlideControlPanel />}

            {/* ── TELEPROMPTER CONFIG ── */}
            {leftTab === "teleprompter" && (
              <div className="flex flex-col gap-4 animate-fadeIn">
                
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-mono font-bold text-[#444444] uppercase tracking-[0.15em]">SCRIPT COCKPIT</p>
                  <button
                    onClick={() => setTeleprompter({ visible: !teleprompter.visible })}
                    className={`text-[9px] font-mono font-bold px-2.5 py-1 rounded-full uppercase tracking-wider transition-colors border ${
                      teleprompter.visible
                        ? "bg-[#c0c1ff]/15 border-[#c0c1ff]/30 text-[#c0c1ff]"
                        : "bg-transparent border-[#444444]/40 text-[#908fa0] hover:text-[#c7c4d7]"
                    }`}
                  >
                    {teleprompter.visible ? "SCROLLING" : "PAUSED"}
                  </button>
                </div>

                {/* Textarea script editor */}
                <div className="relative">
                  <textarea
                    value={scriptText}
                    onChange={(e) => setScriptText(e.target.value)}
                    placeholder="Paste script copy here…"
                    rows={8}
                    className="w-full bg-[#1c1c1c] border border-[#c0c1ff]/10 rounded-xl p-3.5 text-[12px] font-mono text-[#dae2fd] placeholder:text-[#444444] resize-none focus:outline-none focus:border-[#c0c1ff]/40 transition-colors shadow-inner"
                  />
                  <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/60 text-[8px] font-mono text-[#444444] uppercase tracking-wider">
                    {scriptText.split(/\s+/).filter(Boolean).length} WORDS
                  </div>
                </div>

                {/* Custom Prompter Tuning */}
                <div className="bg-[#1c1c1c] rounded-xl border border-[#c0c1ff]/10 p-3.5 shadow-md flex flex-col gap-4">
                  <p className="text-[9px] font-mono font-bold text-[#444444] uppercase tracking-widest border-b border-[#444444]/15 pb-1">PROMPTER TUNING</p>
                  
                  {/* Speed Dial */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#908fa0]">
                      <span className="uppercase tracking-wider">SCROLL VELOCITY</span>
                      <span className="text-[#dae2fd] font-semibold">{teleprompter.speed}x</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="range" min={1} max={10} value={teleprompter.speed}
                        onChange={(e) => setTeleprompter({ speed: Number(e.target.value) })}
                        className="flex-1 accent-[#c0c1ff] cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Font Size Dial */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#908fa0]">
                      <span className="uppercase tracking-wider">TYPOGRAPHY SIZE</span>
                      <span className="text-[#dae2fd] font-semibold">{teleprompter.fontSize}pt</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="range" min={14} max={48} value={teleprompter.fontSize}
                        onChange={(e) => setTeleprompter({ fontSize: Number(e.target.value) })}
                        className="flex-1 accent-[#c0c1ff] cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Mirror trigger */}
                  <button
                    onClick={() => setTeleprompter({ mirrored: !teleprompter.mirrored })}
                    className={`w-full flex items-center justify-center gap-2 py-2 rounded-lg border text-[10px] font-mono font-bold uppercase transition-all duration-300 ${
                      teleprompter.mirrored
                        ? "bg-[#c0c1ff]/15 border-[#c0c1ff]/40 text-[#c0c1ff]"
                        : "bg-[#1c1c1c] border-[#444444]/30 text-[#908fa0] hover:text-[#dae2fd]"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]">flip</span>
                    <span>MIRROR TEXT ENGINE</span>
                  </button>
                </div>
              </div>
            )}

          </div>



        </nav>

        {/* ════════════ CENTER: CANVAS / SETTINGS / SOURCES / TELEPROMPTER ════════════ */}
        {leftTab === "sources" ? (
          <div className="flex-1 min-w-0 overflow-hidden">
            <SourcesPanel />
          </div>
        ) : leftTab === "settings" ? (
          <div className="flex-1 min-w-0 overflow-hidden">
            <SettingsPanel
              branding={branding}
              onChangeBranding={(c) => setBranding((b) => ({ ...b, ...c }))}
            />
          </div>
        ) : leftTab === "teleprompter" ? (
          <TeleprompterPage />
        ) : (
          <>
            <main className="flex-1 flex flex-col min-w-0 bg-[#0d0d0d] overflow-hidden">

              {/* Canvas area */}
              <div className="flex-1 p-5 flex items-center justify-center overflow-hidden min-h-0">
                <div className={`h-full max-h-full aspect-video bg-black rounded-xl border shadow-[0_8px_32px_rgba(0,0,0,0.5)] overflow-hidden relative transition-all duration-300 ${
                  isRecording
                    ? "border-[#ff516a]/40 ring-1 ring-[#ff516a]/25 shadow-[0_8px_32px_rgba(0,0,0,0.5),0_0_28px_rgba(255,81,106,0.08)]"
                    : isPaused
                    ? "border-[#fbbf24]/30 ring-1 ring-[#fbbf24]/20"
                    : "border-[#444444]/40"
                }`}>
                  <PreviewCanvas
                    cameraShape={cameraShape}
                    portraitBlur={portraitBlur}
                    cameraFrame={cameraFrame}
                    branding={branding}
                    onCanvasStream={(s) => { canvasStreamRef.current = s; }}
                    cameraStreamOverride={processedCameraStream}
                  />
                  <CameraSwitcherBar />
                  <DrawingCanvas />
                </div>
              </div>

              {/* ── Bottom area: timeline + live captions ── */}
              <div className="h-[220px] bg-[#252525] border-t border-[#444444]/30 flex shrink-0">

                {/* Timeline tracks */}
                <div className="flex-1 flex flex-col overflow-hidden border-r border-[#444444]/30 min-w-0">
                  <Timeline />
                </div>

                {/* Live captions console */}
                <div className="w-[290px] shrink-0 flex flex-col bg-[#121212]">
                  <div className="h-8 border-b border-[#444444]/20 flex items-center justify-between px-3 bg-[#252525] shrink-0">
                    <div className="flex items-center gap-1.5 text-[#908fa0]">
                      <span className="material-symbols-outlined" style={{ fontSize: 14 }}>closed_caption</span>
                      <span className="text-[11px] font-mono">Live Transcription</span>
                    </div>
                    {captionsEnabled && captionBackend && (
                      <span className="text-[10px] font-mono text-[#c0c1ff] bg-[#c0c1ff]/10 px-1.5 py-0.5 rounded border border-[#c0c1ff]/20">
                        {captionBackend === "whisper" ? "Whisper.cpp" : "Web Speech"}
                      </span>
                    )}
                  </div>
                  <div className="flex-1 p-3 overflow-y-auto font-mono text-[11px] text-[#908fa0] leading-relaxed">
                    {lines.length > 0 ? (
                      lines.slice(-6).map((line, i) => {
                        const isLast = i === Math.min(lines.length, 6) - 1;
                        return (
                          <p key={i} className={`mb-1.5 ${isLast ? "text-[#dae2fd] flex items-center gap-1.5" : ""}`}>
                            {isLast && (
                              <span className="w-1 h-3 bg-[#c0c1ff] animate-pulse inline-block rounded-full shrink-0" />
                            )}
                            {line.text}
                          </p>
                        );
                      })
                    ) : (
                      <p className="text-[#444444] italic text-[11px]">
                        {captionsEnabled
                          ? "Listening for speech…"
                          : "Enable Live Captions in Sources tab"}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </main>

            {/* ════════════ RIGHT: TELEPROMPTER SIDEBAR ════════════ */}
            <aside className="w-[290px] shrink-0 flex flex-col bg-[#1c1c1c]/90 backdrop-blur-xl border-l border-[#444444]/20 z-40 shadow-[-4px_0_24px_rgba(0,0,0,0.25)]">
              <Teleprompter />
            </aside>
          </>
        )}
      </div>

      {/* ── Modals ── */}
      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
      <AboutPage open={aboutOpen} onClose={() => setAboutOpen(false)} />
      <TelemetryBanner />
    </div>
  );
}
