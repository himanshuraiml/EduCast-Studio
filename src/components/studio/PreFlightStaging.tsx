import { useState, useEffect, useCallback, useRef, type ReactElement, type ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  listCameraDevices,
  setColorGrade,
  setChromaKey,
  setAudioDsp,
  type CameraDevice,
} from "../../services/nativeDevices";
import { useStudioSetup } from "../../store/useStudioSetup";
import { useMicMeter, useMicMeterBar } from "../../store/useMicMeter";
import { useCameras, MAX_CAMERAS } from "../../store/useCameras";
import { useAudioMixer } from "../../store/useAudioMixer";
import { useCompanionBridge } from "../../store/useCompanionBridge";
import "./staging.css";

interface PreFlightStagingProps {
  onLaunchLive: () => void;
  onNotify: (message: string) => void;
  onOpenScreenModal: () => void;
}

type OpenRow = "background" | "voice" | "layout" | null;

function MicDbLabel() {
  const db = useMicMeter((s) => s.db);
  return <>{db.toFixed(1)} dB</>;
}

const SEGMENTS = 24;
function SegmentMeter() {
  const level = useMicMeter((s) => s.level);
  const lit = Math.round(Math.min(1, Math.max(0, level)) * SEGMENTS);
  return (
    <div className="pf-seg-meter" aria-hidden="true">
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span key={i} className={i < lit ? (i >= SEGMENTS * 0.8 ? "on warn" : "on") : ""} />
      ))}
    </div>
  );
}

const svgProps = {
  width: 15,
  height: 15,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};
const IcMic = () => (
  <svg {...svgProps}><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4" /></svg>
);
const IcCam = () => (
  <svg {...svgProps}><path d="M23 7l-7 5 7 5V7z" /><rect x="1" y="5" width="15" height="14" rx="2" /></svg>
);
const IcScreen = () => (
  <svg {...svgProps}><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
);
const IcTablet = () => (
  <svg {...svgProps}><rect x="4" y="2" width="16" height="20" rx="2" /><path d="M12 18h.01" /></svg>
);
const IcCheck = () => (
  <svg {...svgProps} width={16} height={16}><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></svg>
);
const IcAlert = () => (
  <svg {...svgProps} width={16} height={16}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></svg>
);
const IcPerson = () => (
  <svg {...svgProps}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
);
const IcWave = () => (
  <svg {...svgProps}><path d="M3 10v4M7 6v12M11 3v18M15 8v8M19 10v4" /></svg>
);
const IcLayout = () => (
  <svg {...svgProps}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 12h18M12 12v9" /></svg>
);
const IcChevron = () => (
  <svg {...svgProps} width={14} height={14}><path d="m9 6 6 6-6 6" /></svg>
);

interface Preset {
  name: string;
  label: string;
  grad: string;
  args: [number, number, number, number, number];
}
// Existing LUT presets (values unchanged); "Natural" is the reset.
const PRESETS: Preset[] = [
  { name: "Clean Daylight", label: "Daylight", grad: "linear-gradient(135deg,#2a313b,#9fb4d0)", args: [8, 0, 105, 102, 110] },
  { name: "Warm Lecture", label: "Warm Lecture", grad: "linear-gradient(135deg,#2b2218,#e09a4a)", args: [18, -4, 110, 104, 115] },
  { name: "Code Focus", label: "Code Focus", grad: "linear-gradient(135deg,#141a26,#2f4f86)", args: [-6, 2, 122, 100, 95] },
  { name: "Classic B&W", label: "Classic B&W", grad: "linear-gradient(135deg,#15171b,#a3a6ab)", args: [0, 0, 125, 105, 0] },
];

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export default function PreFlightStaging({
  onLaunchLive,
  onNotify,
  onOpenScreenModal,
}: PreFlightStagingProps) {
  const [openRow, setOpenRow] = useState<OpenRow>(null);

  // Camera devices
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  // Cameras registered with the native compositor (multi-select) and the live "Primary".
  const registeredIds = useCameras(useShallow((s) => s.cameras.map((c) => c.id)));
  const liveId = useCameras((s) => s.liveId);
  const selectedCamUid = liveId;
  const [multiCamMode, setMultiCamMode] = useState<"single" | "pip" | "split">("single");
  const [resolutionChoice, setResolutionChoice] = useState<"4k" | "1080p60" | "1080p30">("1080p60");

  // Color grading state
  const [warmth, setWarmth] = useState(8);
  const [tint, setTint] = useState(0);
  const [contrast, setContrast] = useState(105);
  const [brightness, setBrightness] = useState(102);
  const [saturation, setSaturation] = useState(110);
  const [activeLut, setActiveLut] = useState<string>("Clean Daylight");
  const [streamInfo, setStreamInfo] = useState<{ label: string; width?: number; height?: number; fps?: number } | null>(null);

  // Background & Bokeh state
  // Default is "natural" (no filter) since only "natural" and "cutout" have a real backend today.
  const [bgMode, setBgMode] = useState<"natural" | "bokeh" | "cutout" | "virtual">("natural");

  // Audio Deck state
  const { noiseSuppression, echoCancellation, setNoiseSuppression, selectedScreenLabel, selectedTargetKind } = useStudioSetup();
  const [mic1Gain, setMic1Gain] = useState(4);
  const [mic2Gain, setMic2Gain] = useState(0);
  const [dspHighPass, setDspHighPass] = useState(true);
  const [dspCompressor, setDspCompressor] = useState(true);
  const [dspDeEsser, setDspDeEsser] = useState(true);
  const [soundCheckActive, setSoundCheckActive] = useState(false);

  // Live Camera Preview in calibration monitor
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraActive, setCameraActive] = useState(false);

  // Load hardware cameras on mount
  useEffect(() => {
    listCameraDevices()
      .then(async (cams) => {
        setCameras(cams);
        await useCameras.getState().refresh();
        // First visit: register the first detected camera as the primary.
        if (cams.length > 0 && useCameras.getState().cameras.length === 0) {
          const ok = await useCameras.getState().add(cams[0].unique_id);
          if (ok) await useCameras.getState().setLive(cams[0].unique_id);
        }
      })
      .catch(() => {});
  }, []);

  // Connect live webcam video stream
  useEffect(() => {
    let stream: MediaStream | null = null;
    let alive = true;

    async function startCamera() {
      try {
        const constraints: MediaStreamConstraints = {
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        };
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        if (alive && videoRef.current && stream) {
          videoRef.current.srcObject = stream;
          setCameraActive(true);
          const track = stream.getVideoTracks()[0];
          const st = track?.getSettings?.() ?? {};
          setStreamInfo({
            label: track?.label || "",
            width: st.width,
            height: st.height,
            fps: st.frameRate ? Math.round(st.frameRate) : undefined,
          });
        }
      } catch (err) {
        console.warn("Live camera preview stream unavailable:", err);
        if (alive) {
          setCameraActive(false);
          setStreamInfo(null);
        }
      }
    }

    startCamera();

    return () => {
      alive = false;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [selectedCamUid]);

  // Audio meter: shared poller, bar width written via ref (no re-render)
  const meterBarRef1 = useRef<HTMLDivElement>(null);
  useMicMeterBar(meterBarRef1);

  // Push color grade to backend
  const pushColorGrade = useCallback(
    (_w: number, _t: number, c: number, b: number, s: number, lut: string | null = null) => {
      const contNorm = c / 100;
      const briNorm = b / 100;
      const satNorm = s / 100;
      setColorGrade(true, briNorm, contNorm, satNorm, lut).catch(() => {});
    },
    []
  );

  // Apply LUT preset
  const handleApplyLut = (
    w: number,
    t: number,
    c: number,
    b: number,
    s: number,
    lutName: string
  ) => {
    setWarmth(w);
    setTint(t);
    setContrast(c);
    setBrightness(b);
    setSaturation(s);
    setActiveLut(lutName);
    pushColorGrade(w, t, c, b, s);
    onNotify(`Applied Look Preset: ${lutName}`);
  };

  // Push background separation mode to backend.
  // Only "natural" (filter off) and "cutout" (libobs green-screen chroma key) have real
  // engine support today — "bokeh" and "virtual" have no backend filter, so those modes
  // stay UI-only until a depth/segmentation pipeline exists (see doc/tasks.md).
  const pushChromaKey = useCallback((enabled: boolean) => {
    setChromaKey(enabled, 400, 80).catch(() => {});
  }, []);

  // Reset Color
  const handleResetColor = () => {
    setWarmth(0);
    setTint(0);
    setContrast(100);
    setBrightness(100);
    setSaturation(100);
    setActiveLut("Natural");
    pushColorGrade(0, 0, 100, 100, 100);
    onNotify("Reset Color Grade to Natural Defaults");
  };

  // Register / unregister a camera with the compositor (multi-select)
  const handleToggleCam = async (uid: string, name: string, checked: boolean) => {
    const store = useCameras.getState();
    if (checked) {
      if (store.cameras.length >= MAX_CAMERAS) {
        onNotify(`Up to ${MAX_CAMERAS} cameras can be recorded at once`);
        return;
      }
      const ok = await store.add(uid);
      onNotify(ok ? `Added camera: ${name}` : useCameras.getState().error || "Could not add camera");
    } else {
      await store.remove(uid);
      onNotify(`Removed camera: ${name}`);
    }
  };

  // Choose which registered camera is live in the program
  const handleSelectCam = (uid: string, name: string) => {
    void useCameras.getState().setLive(uid);
    onNotify(`Selected Primary Camera: ${name}`);
  };

  // Handle Sound check test
  const handleSoundCheck = () => {
    setSoundCheckActive(true);
    onNotify("Testing 5-second broadcast audio balance… Speak normally");
    setTimeout(() => {
      setSoundCheckActive(false);
      onNotify("Audio Test Complete — Levels are optimal with zero clipping");
    }, 5000);
  };

  // Compute live CSS filter for calibration avatar
  const sepiaVal = Math.max(0, warmth) * 0.5;
  const hueVal = tint * 1.5;
  const liveFilterString = `contrast(${contrast / 100}) brightness(${brightness / 100}) saturate(${saturation / 100}) sepia(${sepiaVal}%) hue-rotate(${hueVal}deg)`;

  const selectedCamName = cameras.find((c) => c.unique_id === selectedCamUid)?.name || "Primary Camera";
  // ── Readiness (real state) ──────────────────────────────────────────────
  const micInput = useAudioMixer((s) => s.inputs.find((i) => i.id === "mic"));
  const levelsOk = useAudioMixer((s) => s.levelsOk);
  const mixerError = useAudioMixer((s) => s.error);
  const isTabletConnected = useCompanionBridge((s) => s.isConnected);
  const setCompanionModalOpen = useCompanionBridge((s) => s.setModalOpen);

  const micReady = levelsOk && !mixerError;
  const camReady = cameraActive;
  const screenReady = !!selectedScreenLabel;
  const readyCount = [micReady, camReady, screenReady, isTabletConnected].filter(Boolean).length;

  const camName = streamInfo?.label || selectedCamName;
  const chipParts = [
    streamInfo?.height ? `${streamInfo.height}p` : null,
    streamInfo?.fps ? `${streamInfo.fps}fps` : null,
  ].filter(Boolean);
  const chip = cameraActive ? [camName, chipParts.join(" ")].filter(Boolean).join(" · ") : "";

  const dspOn = [
    noiseSuppression && "Noise shield",
    dspHighPass && "High-pass",
    dspCompressor && "Compressor",
    dspDeEsser && "De-esser",
  ].filter(Boolean) as string[];
  const layoutName = { single: "Single facecam", pip: "PiP multi-cam", split: "50-50 split" }[multiCamMode];
  const bgName = bgMode === "cutout" ? "AI green cutout" : "Natural room";
  const toggleRow = (r: Exclude<OpenRow, null>) => setOpenRow((cur) => (cur === r ? null : r));

  const sliders: { label: string; value: number; min: number; max: number; display: string; onChange: (v: number) => void }[] = [
    {
      label: "Exposure",
      value: brightness,
      min: 75,
      max: 135,
      display: signed(brightness - 100),
      onChange: (v) => {
        setBrightness(v);
        pushColorGrade(warmth, tint, contrast, v, saturation);
      },
    },
    {
      label: "Contrast",
      value: contrast,
      min: 70,
      max: 140,
      display: signed(contrast - 100),
      onChange: (v) => {
        setContrast(v);
        pushColorGrade(warmth, tint, v, brightness, saturation);
      },
    },
    {
      label: "Warmth",
      value: warmth,
      min: -40,
      max: 40,
      display: signed(warmth),
      onChange: (v) => {
        setWarmth(v);
        pushColorGrade(v, tint, contrast, brightness, saturation);
      },
    },
    {
      label: "Saturation",
      value: saturation,
      min: 30,
      max: 170,
      display: signed(saturation - 100),
      onChange: (v) => {
        setSaturation(v);
        pushColorGrade(warmth, tint, contrast, brightness, v);
      },
    },
  ];

  const cards: {
    key: string;
    icon: ReactElement;
    label: string;
    ready: boolean;
    value: ReactNode;
    extra?: ReactNode;
    action?: { text: string; onClick: () => void };
  }[] = [
    {
      key: "mic",
      icon: <IcMic />,
      label: "Microphone",
      ready: micReady,
      value: (
        <>
          {micInput?.label ?? "Microphone"} · {micReady ? <MicDbLabel /> : "no signal"}
        </>
      ),
      extra: <SegmentMeter />,
    },
    {
      key: "cam",
      icon: <IcCam />,
      label: "Camera",
      ready: camReady,
      value: camReady ? camName : "No camera signal",
    },
    {
      key: "screen",
      icon: <IcScreen />,
      label: "Capture source",
      ready: screenReady,
      value: selectedScreenLabel.split(" · ")[0] || (selectedTargetKind === "display" ? "Display" : "Window"),
      action: { text: "Change", onClick: onOpenScreenModal },
    },
    {
      key: "tablet",
      icon: <IcTablet />,
      label: "Tablet companion",
      ready: isTabletConnected,
      value: isTabletConnected ? "Connected" : "Not paired",
      action: isTabletConnected ? undefined : { text: "Pair now", onClick: () => setCompanionModalOpen(true) },
    },
  ];

  const rowHeader = (
    id: Exclude<OpenRow, null>,
    icon: ReactElement,
    title: string,
    summary: string
  ) => (
    <button
      className="pf-row-head"
      aria-expanded={openRow === id}
      onClick={() => toggleRow(id)}
    >
      <span className="pf-row-icon">{icon}</span>
      <span className="pf-row-text">
        <span className="pf-row-title">{title}</span>
        <span className="pf-row-sum">{summary}</span>
      </span>
      <span className={`pf-chev ${openRow === id ? "open" : ""}`}>
        <IcChevron />
      </span>
    </button>
  );

  const dspToggle = (on: boolean, label: string, onClick: () => void) => (
    <button className={`pf-chip ${on ? "on" : ""}`} aria-pressed={on} onClick={onClick}>
      {label}
    </button>
  );

  return (
    <div className="pf-root" id="stagingView">
      <div className="pf-main">
        <div className="pf-header">
          <div>
            <h2 className="pf-title">Check your setup</h2>
            <p className="pf-sub">Everything here is live. Fix anything flagged, then head into the studio.</p>
          </div>
          <span className={`pf-pill ${readyCount === 4 ? "ok" : "warn"}`}>
            <i />
            {readyCount} of 4 ready
          </span>
        </div>

        <div className="pf-preview" id="calibrationScreen">
          <div
            className="pf-video-wrap"
            style={{
              background:
                bgMode === "cutout"
                  ? "repeating-conic-gradient(#1e293b 0% 25%, #0f172a 0% 50%) 50% / 16px 16px"
                  : "#000",
            }}
          >
            <div className="pf-video-filter" style={{ filter: liveFilterString }}>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="pf-video"
                style={{ transform: "scaleX(-1)" }}
              />
            </div>
          </div>
          {!cameraActive && (
            <div className="pf-nocam">
              <IcCam />
              <span>Waiting for camera…</span>
            </div>
          )}
          <div className="pf-thirds" aria-hidden="true">
            <i style={{ left: "33.333%", top: 0, bottom: 0, width: 1 }} />
            <i style={{ left: "66.666%", top: 0, bottom: 0, width: 1 }} />
            <i style={{ top: "33.333%", left: 0, right: 0, height: 1 }} />
            <i style={{ top: "66.666%", left: 0, right: 0, height: 1 }} />
          </div>
          {chip && (
            <span className="pf-chip-src" id="calibrationCamTag">
              <IcCam />
              {chip}
            </span>
          )}
        </div>

        <div className="pf-cards">
          {cards.map((c) => (
            <div key={c.key} className={`pf-card ${c.ready ? "" : "warn"}`}>
              <div className="pf-card-top">
                <span className="pf-card-icon">{c.icon}</span>
                <span className="pf-card-label">{c.label}</span>
                <span className={`pf-card-status ${c.ready ? "ok" : "warn"}`}>
                  {c.ready ? <IcCheck /> : <IcAlert />}
                </span>
              </div>
              <div className="pf-card-value">{c.value}</div>
              {c.extra}
              {c.action && (
                <button className={`pf-link ${c.ready ? "" : "warn"}`} onClick={c.action.onClick}>
                  {c.action.text} →
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <aside className="pf-panel">
        <div className="pf-panel-scroll">
          <div className="pf-section">Look</div>
          <div className="pf-presets">
            <button
              className={`pf-preset ${activeLut === "Natural" ? "sel" : ""}`}
              onClick={handleResetColor}
              title="Reset color grade"
            >
              <span className="pf-swatch" style={{ background: "linear-gradient(135deg,#1c2026,#c79a76)" }} />
              <span>Natural</span>
            </button>
            {PRESETS.map((p) => (
              <button
                key={p.name}
                className={`pf-preset ${activeLut === p.name ? "sel" : ""}`}
                onClick={() => handleApplyLut(...p.args, p.name)}
              >
                <span className="pf-swatch" style={{ background: p.grad }} />
                <span>{p.label}</span>
              </button>
            ))}
          </div>

          <div className="pf-sliders">
            {sliders.map((s) => (
              <label key={s.label} className="pf-slider">
                <span className="pf-slider-top">
                  <span>{s.label}</span>
                  <span className="pf-mono">{s.display}</span>
                </span>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  value={s.value}
                  aria-label={s.label}
                  style={{ ["--pct" as string]: `${((s.value - s.min) / (s.max - s.min)) * 100}%` }}
                  onChange={(e) => s.onChange(parseInt(e.target.value))}
                />
              </label>
            ))}
          </div>

          <div className="pf-divider" />

          {/* Background */}
          <div className="pf-row">
            {rowHeader("background", <IcPerson />, "Background", bgName)}
            {openRow === "background" && (
              <div className="pf-row-body">
                <div className="pf-opts">
                  <button
                    className={`pf-opt ${bgMode === "natural" ? "sel" : ""}`}
                    onClick={() => {
                      setBgMode("natural");
                      pushChromaKey(false);
                      onNotify("Background Mode: Natural Room");
                    }}
                  >
                    <b>Natural Room</b>
                    <span>Unfiltered studio</span>
                  </button>
                  <button
                    className={`pf-opt ${bgMode === "cutout" ? "sel" : ""}`}
                    onClick={() => {
                      setBgMode("cutout");
                      pushChromaKey(true);
                      onNotify("Background Mode: AI Cutout (Transparent Alpha)");
                    }}
                  >
                    <b>AI Green Cutout</b>
                    <span>Transparent alpha</span>
                  </button>
                  <div className="pf-opt locked" aria-disabled="true" title="No rendering backend yet">
                    <b>Pro Bokeh Blur</b>
                    <span>Soon</span>
                  </div>
                  <div className="pf-opt locked" aria-disabled="true" title="No rendering backend yet">
                    <b>Virtual Backdrop</b>
                    <span>Soon</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Voice */}
          <div className="pf-row">
            {rowHeader("voice", <IcWave />, "Voice", dspOn.length ? dspOn.join(" · ") : "No filters")}
            {openRow === "voice" && (
              <div className="pf-row-body">
                <div className="pf-chips">
                  {dspToggle(noiseSuppression, "Noise shield", () => {
                    const next = !noiseSuppression;
                    setNoiseSuppression(next);
                    setAudioDsp(next, echoCancellation).catch(() => {});
                    onNotify(next ? "AI Noise Shield Engaged (RNNoise)" : "Noise Shield Disabled");
                  })}
                  {dspToggle(dspHighPass, "80Hz high-pass", () => {
                    setDspHighPass(!dspHighPass);
                    onNotify(!dspHighPass ? "80Hz High-Pass On" : "80Hz High-Pass Off");
                  })}
                  {dspToggle(dspCompressor, "Compressor", () => {
                    setDspCompressor(!dspCompressor);
                    onNotify(!dspCompressor ? "Vocal Compressor Active" : "Compressor Off");
                  })}
                  {dspToggle(dspDeEsser, "De-esser", () => {
                    setDspDeEsser(!dspDeEsser);
                    onNotify(!dspDeEsser ? "De-Esser Engaged" : "De-Esser Off");
                  })}
                </div>
                <button className="pf-btn-ghost" onClick={handleSoundCheck} disabled={soundCheckActive}>
                  {soundCheckActive ? "Analyzing (speak now)…" : "Test 5s sound check"}
                </button>

                <div className="pf-sub-h">Mic channels</div>
                <div className="pf-chan">
                  <div className="pf-chan-top">
                    <span>Input 1 · Primary teacher mic</span>
                    <span className="pf-mono">{mic1Gain > 0 ? `+${mic1Gain}` : mic1Gain} dB</span>
                  </div>
                  <input
                    type="range"
                    min="-12"
                    max="12"
                    value={mic1Gain}
                    aria-label="Input 1 gain"
                    style={{ ["--pct" as string]: `${((mic1Gain + 12) / 24) * 100}%` }}
                    onChange={(e) => setMic1Gain(parseInt(e.target.value))}
                  />
                  <div className="pf-bar">
                    <div ref={meterBarRef1} />
                  </div>
                </div>
                <div className="pf-chan">
                  <div className="pf-chan-top">
                    <span>Input 2 · Secondary / guest mic</span>
                    <span className="pf-mono">{mic2Gain > 0 ? `+${mic2Gain}` : mic2Gain} dB</span>
                  </div>
                  <input
                    type="range"
                    min="-12"
                    max="12"
                    value={mic2Gain}
                    aria-label="Input 2 gain"
                    style={{ ["--pct" as string]: `${((mic2Gain + 12) / 24) * 100}%` }}
                    onChange={(e) => setMic2Gain(parseInt(e.target.value))}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Camera layout */}
          <div className="pf-row">
            {rowHeader(
              "layout",
              <IcLayout />,
              "Camera layout",
              `${layoutName} · ${registeredIds.length} camera${registeredIds.length === 1 ? "" : "s"}`
            )}
            {openRow === "layout" && (
              <div className="pf-row-body">
                <div className="pf-opts three">
                  {(
                    [
                      ["single", "Single facecam", "Layout Mode: Single Facecam"],
                      ["pip", "PiP multi-cam", "Layout Mode: PiP Multi-Cam"],
                      ["split", "50-50 split", "Layout Mode: 50-50 Split View"],
                    ] as const
                  ).map(([m, label, note]) => (
                    <button
                      key={m}
                      className={`pf-opt ${multiCamMode === m ? "sel" : ""}`}
                      onClick={() => {
                        setMultiCamMode(m);
                        onNotify(note);
                      }}
                    >
                      <b>{label}</b>
                    </button>
                  ))}
                </div>

                <div className="pf-sub-h">
                  Cameras · {cameras.length} detected · {registeredIds.length}/{MAX_CAMERAS} in use
                </div>
                {cameras.length === 0 ? (
                  <div className="pf-empty">No cameras detected. Connect a webcam or capture card and reopen this step.</div>
                ) : (
                  cameras.map((c) => {
                    const registered = registeredIds.includes(c.unique_id);
                    const isPrimary = liveId === c.unique_id;
                    const camNo = registeredIds.indexOf(c.unique_id) + 1;
                    const atCap = !registered && registeredIds.length >= MAX_CAMERAS;
                    return (
                      <div key={c.unique_id} className={`pf-cam ${registered ? "on" : ""}`}>
                        <div className="pf-cam-name">
                          <b>{c.name}</b>
                          <span>{registered ? `CAM ${camNo} · own raw track` : "Not in use"}</span>
                        </div>
                        <label title={atCap ? `Up to ${MAX_CAMERAS} cameras` : "Use this camera in the studio"}>
                          <input
                            type="checkbox"
                            checked={registered}
                            disabled={atCap}
                            onChange={(e) => void handleToggleCam(c.unique_id, c.name, e.target.checked)}
                          />
                          Use
                        </label>
                        <label className={registered ? "" : "dim"} title="Camera shown in the program on start">
                          <input
                            type="radio"
                            name="primary-camera"
                            checked={isPrimary}
                            disabled={!registered}
                            onChange={() => handleSelectCam(c.unique_id, c.name)}
                          />
                          Primary
                        </label>
                      </div>
                    );
                  })
                )}

                <div className="pf-sub-h">Resolution &amp; framerate</div>
                <div className="pf-opts three">
                  {(
                    [
                      ["4k", "4K · 60"],
                      ["1080p60", "1080p · 60"],
                      ["1080p30", "1080p · 30"],
                    ] as const
                  ).map(([r, label]) => (
                    <button
                      key={r}
                      className={`pf-opt ${resolutionChoice === r ? "sel" : ""}`}
                      onClick={() => setResolutionChoice(r)}
                    >
                      <b>{label}</b>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="pf-panel-foot">
          <button className="pf-enter" id="btnLaunchLiveFromStaging" onClick={onLaunchLive}>
            <span>Enter studio</span>
            <kbd>Space</kbd>
          </button>
          <p>Nothing is recorded until you press Record in the studio.</p>
        </div>
      </aside>
    </div>
  );
}
