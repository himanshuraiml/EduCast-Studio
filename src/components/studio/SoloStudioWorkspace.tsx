import { useState, useEffect, useCallback, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import "./studio.css";
import "./studio-stage.css";
import TopBroadcastBar from "./TopBroadcastBar";
import AudioCockpit from "./AudioCockpit";
import StageCompositor from "./StageCompositor";
import StudioAssetBin from "./StudioAssetBin";
import PreFlightStaging from "./PreFlightStaging";

import PreferencesModal from "../settings/PreferencesModal";
import ScreenSourceModal from "../sources/ScreenSourceModal";
import CompanionPairModal from "./CompanionPairModal";
import { useCompanionBridge } from "../../store/useCompanionBridge";

import { useRecording } from "../../store/useRecording";
import { useLayout } from "../../store/useLayout";
import { useSlidesStore } from "../../store/useSlidesStore";
import { useStudioSetup } from "../../store/useStudioSetup";
import { useBranding } from "../../store/useBranding";
import { useMicMeter, useMicMeterPolling } from "../../store/useMicMeter";
import { useAudioMixer } from "../../store/useAudioMixer";
import { useCameras } from "../../store/useCameras";
import { usePrompterWindow } from "../../store/usePrompterWindow";
import { usePrompterSync } from "../../hooks/usePrompterSync";

import {
  startNativeRecording,
  stopNativeRecording,
  pauseNativeRecording,
  resumeNativeRecording,
} from "../../services/nativeRecording";
import {
  setPreviewVisible,
  sendSlideNext,
  sendSlidePrev,
  setMediaOverlay,
  setBannerOverlay,
  captureSlideFrame,
} from "../../services/nativeDevices";
import { convertFileSrc } from "@tauri-apps/api/core";

export default function SoloStudioWorkspace() {
  const { inSetup, completeSetup, selectedTargetId, selectedTargetKind, setSelectedTarget, echoCancellation, noiseSuppression } = useStudioSetup(
    useShallow((s) => ({
      inSetup: s.inSetup,
      completeSetup: s.completeSetup,
      selectedTargetId: s.selectedTargetId,
      selectedTargetKind: s.selectedTargetKind,
      setSelectedTarget: s.setSelectedTarget,
      echoCancellation: s.echoCancellation,
      noiseSuppression: s.noiseSuppression,
    }))
  );
  const [mode, setMode] = useState<"staging" | "live">(inSetup ? "staging" : "live");
  const [toast, setToast] = useState<string | null>(null);
  // Bumped by StageCompositor's Eye Prompter toggle to flip the sidebar to
  // its Script tab — the native camera surface paints over any in-video
  // overlay, so a floating on-stage prompter can never actually be seen;
  // the sidebar script panel is the one place it's guaranteed visible.
  const [scriptFocusSignal, setScriptFocusSignal] = useState(0);


  // Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [screenModalOpen, setScreenModalOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);

  // Tablet Companion Bridge
  const {
    modalOpen: companionModalOpen,
    setModalOpen: setCompanionModalOpen,
    isConnected: isTabletConnected,
    initDesktopBridge,
    broadcastStateSync,
  } = useCompanionBridge(
    useShallow((s) => ({
      modalOpen: s.modalOpen,
      setModalOpen: s.setModalOpen,
      isConnected: s.isConnected,
      initDesktopBridge: s.initDesktopBridge,
      broadcastStateSync: s.broadcastStateSync,
    }))
  );

  // Audio / Mic state — the mic mute lives in the native mixer (useAudioMixer),
  // so muting really silences the recorded track, not just the UI.
  const micMuted = useAudioMixer((s) => s.inputs.find((i) => i.id === "mic")?.muted ?? false);
  const [isSpeakingWhileMuted, setIsSpeakingWhileMuted] = useState(false);

  // Overlays state
  const [activeLowerThird, setActiveLowerThird] = useState({
    visible: false,
    tag: "",
    title: "",
    sub: "",
  });
  const [activeFormulaBanner, setActiveFormulaBanner] = useState({
    visible: false,
    formula: "",
    desc: "",
  });
  const [activeMediaOverlay, setActiveMediaOverlay] = useState<{
    visible: boolean;
    url: string;
    path?: string;
    name: string;
  } | null>(null);

  // Sync staged media overlay with libobs scene
  useEffect(() => {
    if (activeMediaOverlay?.visible) {
      const src = activeMediaOverlay.path || activeMediaOverlay.url;
      if (src) {
        setMediaOverlay(src, "top-right").catch((err) => {
          console.error("[SoloStudioWorkspace] Failed to set media overlay:", err);
        });
      }
    } else {
      setMediaOverlay(null).catch(() => {});
    }
  }, [activeMediaOverlay]);

  // Clean up overlays on unmount so they do not persist across studio sessions
  useEffect(() => {
    return () => {
      setMediaOverlay(null).catch(() => {});
      setBannerOverlay(null).catch(() => {});
    };
  }, []);

  // Stores — selectors only; handlers read live values via getState()
  const { state, captureRawSources } = useRecording(
    useShallow((s) => ({ state: s.state, captureRawSources: s.captureRawSources }))
  );
  const { setState, setElapsed, setSessionId, setRecordingBlob, setProgramPath, setRawCaptureFailed, addChapter } =
    useRecording.getState();

  const { activeLayout, setLayout, resetSession: resetLayoutSession } = useLayout(
    useShallow((s) => ({ activeLayout: s.activeLayout, setLayout: s.setLayout, resetSession: s.resetSession }))
  );
  const { activeSlideIndex, setActiveSlideIndex, slideMarkers } = useSlidesStore(
    useShallow((s) => ({
      activeSlideIndex: s.activeSlideIndex,
      setActiveSlideIndex: s.setActiveSlideIndex,
      slideMarkers: s.slideMarkers,
    }))
  );
  const { branding, setBranding } = useBranding(
    useShallow((s) => ({ branding: s.branding, setBranding: s.setBranding }))
  );

  // Toast helper
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  // Hide native preview surface when any modal is open so modal displays cleanly on top
  useEffect(() => {
    const isModalOpen = settingsOpen || screenModalOpen || shortcutsModalOpen || companionModalOpen;
    setPreviewVisible(!isModalOpen).catch(() => {});
  }, [settingsOpen, screenModalOpen, shortcutsModalOpen, companionModalOpen]);

  // Speaking while muted detector — reads the shared mic meter (polled only while muted)
  useMicMeterPolling(micMuted);
  useEffect(() => {
    if (!micMuted) {
      setIsSpeakingWhileMuted(false);
      return;
    }
    return useMicMeter.subscribe((m) => {
      if (m.ok && m.level > 0.08) setIsSpeakingWhileMuted(true);
    });
  }, [micMuted]);

  // Recording elapsed timer — drift-free: derived from performance.now() minus
  // the anchor (re-anchored on every resume, so paused time is excluded).
  const clockAnchorRef = useRef({ startPerf: 0, baseMs: 0 });
  useEffect(() => {
    if (state !== "recording") return;
    clockAnchorRef.current = { startPerf: performance.now(), baseMs: useRecording.getState().elapsedMs };
    const timer = setInterval(() => {
      const { startPerf, baseMs } = clockAnchorRef.current;
      const ms = baseMs + (performance.now() - startPerf);
      // Only publish when the displayed second changes.
      if (Math.floor(ms / 1000) !== Math.floor(useRecording.getState().elapsedMs / 1000)) {
        useRecording.getState().setElapsed(Math.floor(ms));
      }
    }, 250);
    return () => clearInterval(timer);
  }, [state]);

  // Recording transport handlers
  const handleStartRecord = useCallback(async () => {
    const sid = crypto.randomUUID();
    setSessionId(sid);
    setProgramPath(null);
    setElapsed(0);
    setRawCaptureFailed(false);
    resetLayoutSession();
    try {
      await startNativeRecording(sid, "", captureRawSources, echoCancellation, noiseSuppression);
      setState("recording");
      showToast("🔴 Recording Started — On Air");
    } catch (err) {
      console.error("Failed to start recording:", err);
      const msg = typeof err === "string" ? err : (err as any)?.message || "Failed to start recording";
      showToast(msg);
    }
  }, [setSessionId, setElapsed, setState, captureRawSources, setRawCaptureFailed, resetLayoutSession, echoCancellation, noiseSuppression, showToast, setProgramPath]);

  const handlePauseRecord = useCallback(async () => {
    try {
      await pauseNativeRecording();
      setState("paused");
      showToast("⏸ Recording Paused");
    } catch (err) {
      console.error("Failed to pause recording:", err);
    }
  }, [setState, showToast]);

  const handleResumeRecord = useCallback(async () => {
    try {
      await resumeNativeRecording();
      setState("recording");
      showToast("▶ Recording Resumed");
    } catch (err) {
      console.error("Failed to resume recording:", err);
    }
  }, [setState, showToast]);

  const handleStopRecord = useCallback(async () => {
    try {
      const res = await stopNativeRecording();
      const dur = res.duration_ms || useRecording.getState().elapsedMs;
      setState("reviewing");
      setRawCaptureFailed(res.raw_capture_requested && !res.has_raw_sources);
      const filePath = res.program_path || res.path;
      const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
      if (filePath && inTauri) {
        // Review/export stream the file by path (asset protocol) — never load the MP4 into memory.
        setProgramPath(filePath);
        setRecordingBlob(null, dur);
      } else if (filePath) {
        // Browser preview fallback only.
        setProgramPath(null);
        const blob = await fetch(convertFileSrc(filePath)).then((r) => r.blob()).catch(() => null);
        setRecordingBlob(blob, dur);
      } else {
        setProgramPath(null);
        setRecordingBlob(null, dur);
      }
    } catch (err) {
      console.error("Failed to stop recording:", err);
      setState("reviewing");
    }
  }, [setState, setRecordingBlob, setProgramPath, setRawCaptureFailed]);

  // Drop Chapter Bookmark
  const handleBookmark = useCallback(() => {
    const elapsedMs = useRecording.getState().elapsedMs;
    const nextIdx = useRecording.getState().chapters.length + 1;
    const label = `Chapter ${nextIdx}: Checkpoint`;
    addChapter({
      id: crypto.randomUUID(),
      timestamp: elapsedMs,
      label,
    });
    showToast(`Marker dropped at ${formatTime(elapsedMs)}`);
  }, [addChapter, showToast]);

  // Instant Retake
  const handleRetake = useCallback(() => {
    const next = Math.max(0, useRecording.getState().elapsedMs - 20_000);
    setElapsed(next);
    clockAnchorRef.current = { startPerf: performance.now(), baseMs: next };
    showToast("Instant Retake — Rewound 20 seconds");
  }, [setElapsed, showToast]);

  function formatTime(ms: number): string {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const h = Math.floor(m / 60);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(h)}:${pad(m % 60)}:${pad(s % 60)}`;
  }

  // Live Presentation Slide Navigation (PowerPoint / Keynote)
  const handleNextSlide = useCallback(async () => {
    try {
      await sendSlideNext("auto");
    } catch (err) {
      console.warn("Could not advance presentation slide:", err);
    }
    const next = activeSlideIndex + 1;
    setActiveSlideIndex(next);
    showToast(`Next Slide [→]`);

    // Capture slide frame and broadcast to iPad
    setTimeout(() => {
      captureSlideFrame(selectedTargetId).then(() => {
        useCompanionBridge.getState().broadcastStateSync(`/api/live-slide.jpg?t=${Date.now()}`);
      }).catch(() => {});
    }, 200);

    if (state === "recording") {
      const slideTitle = slideMarkers.find((s) => s.slideIndex === next)?.title || `Slide ${next}`;
      addChapter({
        id: crypto.randomUUID(),
        timestamp: useRecording.getState().elapsedMs,
        label: slideTitle,
      });
    }
  }, [activeSlideIndex, state, slideMarkers, addChapter, setActiveSlideIndex, showToast, selectedTargetId]);

  const handlePrevSlide = useCallback(async () => {
    try {
      await sendSlidePrev("auto");
    } catch (err) {
      console.warn("Could not go to previous presentation slide:", err);
    }
    const next = Math.max(1, activeSlideIndex - 1);
    setActiveSlideIndex(next);
    showToast(`Previous Slide [←]`);

    // Capture slide frame and broadcast to iPad
    setTimeout(() => {
      captureSlideFrame(selectedTargetId).then(() => {
        useCompanionBridge.getState().broadcastStateSync(`/api/live-slide.jpg?t=${Date.now()}`);
      }).catch(() => {});
    }, 200);
  }, [activeSlideIndex, setActiveSlideIndex, showToast, selectedTargetId]);

  const toggleMicMute = useCallback(() => {
    const next = !(useAudioMixer.getState().inputs.find((i) => i.id === "mic")?.muted ?? false);
    void useAudioMixer.getState().setMuted("mic", next);
    showToast(next ? "Microphone Muted" : "Microphone Live");
  }, [showToast]);
  const unmuteMic = useCallback(() => {
    void useAudioMixer.getState().setMuted("mic", false);
  }, []);
  const openScreenModal = useCallback(() => setScreenModalOpen(true), []);
  const closeMediaOverlay = useCallback(() => setActiveMediaOverlay(null), []);
  const requestScript = useCallback(() => setScriptFocusSignal((n) => n + 1), []);

  // Keep latest slide handlers in refs so bridge listener never gets stale or triggers teardown
  const nextSlideRef = useRef(handleNextSlide);
  nextSlideRef.current = handleNextSlide;
  const prevSlideRef = useRef(handlePrevSlide);
  prevSlideRef.current = handlePrevSlide;
  const stableNextSlide = useCallback(() => nextSlideRef.current(), []);
  const stablePrevSlide = useCallback(() => prevSlideRef.current(), []);

  // Prompter window state mirroring + camera list (hotkeys read it via getState)
  usePrompterSync();
  useEffect(() => {
    void useCameras.getState().refresh();
    return () => {
      // Don't leave the prompter window orphaned when the studio unmounts.
      void usePrompterWindow.getState().close();
    };
  }, []);

  // Initialize Tablet Companion Bridge (stable connection)
  useEffect(() => {
    const cleanup = initDesktopBridge(
      () => nextSlideRef.current(),
      () => prevSlideRef.current()
    );
    return cleanup;
  }, [initDesktopBridge]);

  useEffect(() => {
    broadcastStateSync();
  }, [activeLayout, activeSlideIndex, state, broadcastStateSync]);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const launchLive = useCallback(() => {
    completeSetup();
    setMode("live");
    showToast("Live Studio Armed — All Systems Ready");
  }, [completeSetup, showToast]);
  const launchLiveRef = useRef(launchLive);
  launchLiveRef.current = launchLive;

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept when typing in inputs/textareas
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea") return;

      // Alt+1..9 cut the live camera. e.code (not e.key): on macOS Alt+digit types a symbol.
      if (e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code)) {
        const idx = Number(e.code.slice(5)) - 1;
        const cam = useCameras.getState().cameras[idx];
        e.preventDefault();
        if (cam) {
          void useCameras.getState().setLive(cam.id);
          showToast(`Live Camera ${idx + 1}: ${cam.label}`);
        }
        return;
      }

      // Keys 1–4 (layouts) — Alt is reserved for camera cuts above
      if (e.altKey) return;
      if (e.key === "1") {
        setLayout(1);
        showToast("Switched Layout: [1] Slides + PiP");
      } else if (e.key === "2") {
        setLayout(3);
        showToast("Switched Layout: [2] Speaker Focus");
      } else if (e.key === "3") {
        setLayout(2);
        showToast("Switched Layout: [3] Code Demo");
      } else if (e.key === "4") {
        setLayout(6);
        showToast("Switched Layout: [4] Chalkboard");
      } else if (e.key === " ") {
        e.preventDefault();
        // Staging: nothing is recorded until Record — Space arms/launches live instead.
        if (modeRef.current === "staging") launchLiveRef.current();
        else if (state === "idle") handleStartRecord();
        else if (state === "recording") handlePauseRecord();
        else if (state === "paused") handleResumeRecord();
      } else if (e.key.toLowerCase() === "m" && !e.shiftKey) {
        handleBookmark();
      } else if (e.key.toLowerCase() === "m" && e.shiftKey) {
        toggleMicMute();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "r") {
        e.preventDefault();
        handleRetake();
      } else if (e.key.toLowerCase() === "q") {
        const next = activeLayout === 1 ? 4 : 1;
        setLayout(next);
        showToast(next === 1 ? "Teacher Camera PiP Live [Q]" : "Teacher Camera Feed Hidden [Q]");
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNextSlide();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrevSlide();
      } else if (e.key === "?") {
        setShortcutsModalOpen(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    state,
    setLayout,
    handleStartRecord,
    handlePauseRecord,
    handleResumeRecord,
    handleBookmark,
    handleRetake,
    handleNextSlide,
    handlePrevSlide,
    activeLayout,
    showToast,
    toggleMicMute,
  ]);

  return (
    <div className="flex flex-col h-screen w-screen bg-[var(--bg-root)] text-[var(--text-main)] overflow-hidden font-sans select-none">
      {/* 1. Top Master Broadcast Bar */}
      <TopBroadcastBar
        mode={mode}
        onModeChange={(m) => {
          setMode(m);
          showToast(`Switched to ${m === "staging" ? "Pre-Flight Staging" : "Live Studio"}`);
        }}
        onStartRecord={handleStartRecord}
        onPauseRecord={handlePauseRecord}
        onResumeRecord={handleResumeRecord}
        onStopRecord={handleStopRecord}
        onBookmark={handleBookmark}
        onRetake={handleRetake}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenShortcuts={() => setShortcutsModalOpen(true)}
        micMuted={micMuted}
        onUnmuteMic={unmuteMic}
        isSpeakingWhileMuted={isSpeakingWhileMuted}
        onOpenTabletCompanion={() => setCompanionModalOpen(true)}
        isTabletConnected={isTabletConnected}
      />

      {/* 2. Main Body: Switch between Pre-Flight Staging and Live Studio */}
      {mode === "staging" ? (
        <PreFlightStaging
          onLaunchLive={launchLive}
          onNotify={showToast}
          onOpenScreenModal={() => setScreenModalOpen(true)}
        />
      ) : (
        <main className="studio-stage">
          {/* Left Cockpit: Audio Console & Feed Controls */}
          <AudioCockpit
            onToggleMicMute={toggleMicMute}
            onOpenSourceModal={openScreenModal}
            onNotify={showToast}
          />

          {/* Center: 16:9 Multi-Source Stage Compositor with bottom Director Dock */}
          <StageCompositor
            onNotify={showToast}
            activeLowerThird={activeLowerThird}
            activeFormulaBanner={activeFormulaBanner}
            activeMediaOverlay={activeMediaOverlay}
            onCloseMediaOverlay={closeMediaOverlay}
            onNextSlide={stableNextSlide}
            onPrevSlide={stablePrevSlide}
            onRequestScript={requestScript}
          />

          {/* Right: 5-Tab Studio Asset Bin */}
          <StudioAssetBin
            onNotify={showToast}
            activeLowerThird={activeLowerThird}
            onSetLowerThird={setActiveLowerThird}
            activeFormulaBanner={activeFormulaBanner}
            onSetFormulaBanner={setActiveFormulaBanner}
            activeMediaOverlay={activeMediaOverlay}
            onSetMediaOverlay={setActiveMediaOverlay}
            focusScriptSignal={scriptFocusSignal}
          />
        </main>

      )}

      {/* Toast Notice */}
      {toast && (
        <div className="toast-notice">
          <svg className="w-4 h-4 text-cyan-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span>{toast}</span>
        </div>
      )}

      {/* Shortcuts Modal */}
      {shortcutsModalOpen && (
        <div className="sc-backdrop">
          <div className="sc-modal">
            <div className="sc-head">
              <h3>Solo Educator Studio Hotkeys</h3>
              <button onClick={() => setShortcutsModalOpen(false)} aria-label="Close">✕</button>
            </div>
            <div className="sc-list">
              <div className="sc-row"><span>Switch Teaching Layouts</span><kbd>1 / 2 / 3 / 4</kbd></div>
              <div className="sc-row"><span>Cut to Camera 1-9</span><kbd>Alt + 1-9</kbd></div>
              <div className="sc-row"><span>Record / Pause / Resume</span><kbd>Space</kbd></div>
              <div className="sc-row"><span>Drop Chapter Marker</span><kbd>M</kbd></div>
              <div className="sc-row"><span>Instant Retake (Rewind 20s)</span><kbd>Cmd + R</kbd></div>
              <div className="sc-row"><span>Toggle Annotate</span><kbd>A</kbd></div>
              <div className="sc-row"><span>Toggle Cursor Spotlight</span><kbd>S</kbd></div>
              <div className="sc-row"><span>Toggle Dynamic Region Zoom</span><kbd>Z</kbd></div>
              <div className="sc-row"><span>Toggle Prompter Window</span><kbd>P</kbd></div>
              <div className="sc-row"><span>Toggle Teacher Camera Feed</span><kbd>Q</kbd></div>
              <div className="sc-row"><span>Mute / Unmute Microphone</span><kbd>Shift + M</kbd></div>
              <div className="sc-row"><span>Navigate Slides</span><kbd>← / →</kbd></div>
            </div>
            <button className="sc-ok" onClick={() => setShortcutsModalOpen(false)}>Got it</button>
          </div>
        </div>
      )}

      {/* Preferences & Appearance Modal */}
      <PreferencesModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        branding={branding}
        onChangeBranding={setBranding}
      />

      {/* Screen / Window Source Selector Modal */}
      <ScreenSourceModal
        open={screenModalOpen}
        onClose={() => setScreenModalOpen(false)}
        selectedId={selectedTargetId}
        selectedKind={selectedTargetKind}
        onSelect={(t) => {
          setSelectedTarget(t.kind, t.id, t.name);
          showToast(`Capture source: ${t.name}`);
        }}
      />

      {/* iPad / Tablet Companion Pair Modal */}
      <CompanionPairModal
        isOpen={companionModalOpen}
        onClose={() => setCompanionModalOpen(false)}
      />
    </div>
  );
}
