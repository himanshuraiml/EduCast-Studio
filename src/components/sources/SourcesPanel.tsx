import { useState, useRef, useEffect } from "react";
import { useDevices } from "../../store/useDevices";
import { useRecording } from "../../store/useRecording";
import { stopStream } from "../../services/capture";
import { addCameraSource as addCamSvc, removeCameraSource as removeCamSvc } from "../../services/multiCamera";
import type { CameraSource } from "../../types";
import VirtualBackgroundPicker from "./VirtualBackgroundPicker";

type SourceTab = "display" | "video" | "audio";
type Resolution = "4k" | "1080p" | "720p";
type FPS = 60 | 30 | 24;

const TABS: Array<{ id: SourceTab; label: string; icon: string }> = [
  { id: "display", label: "Display Source", icon: "monitor"  },
  { id: "video",   label: "Video Source",   icon: "videocam" },
  { id: "audio",   label: "Audio Source",   icon: "mic"      },
];

const TAB_META: Record<SourceTab, { title: string; sub: string }> = {
  display: { title: "Display Sources", sub: "Configure and manage screen capture and window sources for your stream."        },
  video:   { title: "Video Sources",   sub: "Configure and manage hardware capture devices for your stream."                },
  audio:   { title: "Audio Sources",   sub: "Configure and manage audio input devices and routing for your stream."         },
};

/* ────────────────── shared primitives ────────────────── */

function PageHeader({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="flex items-start justify-between mb-7 shrink-0">
      <div>
        <h1 className="text-[28px] font-bold text-[#dae2fd] leading-tight">{title}</h1>
        <p className="text-[12px] font-mono text-[#444444] mt-1">{sub}</p>
      </div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[9px] font-bold uppercase tracking-[0.25em] text-[#444444] mb-3">{children}</p>
  );
}

function SegButton<T extends string | number>({
  value, options, onChange,
}: {
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex gap-1">
      {options.map((o) => (
        <button
          key={String(o.id)}
          onClick={() => onChange(o.id)}
          className={`px-4 py-2 rounded-lg border text-[11px] font-mono font-bold transition-all ${
            value === o.id
              ? "border-[#c0c1ff]/50 bg-[#c0c1ff]/10 text-[#dae2fd]"
              : "border-[#2e2e2e] text-[#444444] hover:text-[#908fa0] hover:border-[#444444]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!value)}
      className={`w-10 h-5 rounded-full relative transition-colors shrink-0 ${value ? "bg-[#c0c1ff]" : "bg-[#2e2e2e]"}`}
    >
      <div
        className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${value ? "left-[22px]" : "left-0.5"}`}
      />
    </button>
  );
}

function ConfigFooter({ onReset, onCancel, onSave }: { onReset: () => void; onCancel: () => void; onSave: () => void }) {
  return (
    <div className="flex items-center gap-3 pt-5 border-t border-[#2e2e2e] mt-5">
      <button
        onClick={onReset}
        className="flex items-center gap-1.5 text-[10px] font-mono text-[#444444] hover:text-[#908fa0] transition-colors"
      >
        <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="w-3 h-3">
          <path d="M2 7a5 5 0 105-5H4M4 2v3H1"/>
        </svg>
        Reset to Default
      </button>
      <div className="flex-1" />
      <button
        onClick={onCancel}
        className="px-4 py-2 rounded-lg text-[11px] font-mono text-[#444444] hover:text-[#908fa0] transition-colors"
      >
        Cancel
      </button>
      <button
        onClick={onSave}
        className="px-5 py-2 rounded-lg bg-[#c0c1ff]/15 border border-[#c0c1ff]/40 text-[#c0c1ff] text-[11px] font-mono font-bold uppercase tracking-wider hover:bg-[#c0c1ff]/25 transition-all"
      >
        Save Configuration
      </button>
    </div>
  );
}

/* ────────────────── crop-area preview overlay ────────────────── */

function CropOverlay({ label }: { label: string }) {
  return (
    <div className="absolute inset-6 border border-white/25 rounded pointer-events-none flex items-center justify-center">
      <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-white/50 rounded-tl" />
      <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-white/50 rounded-tr" />
      <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-white/50 rounded-bl" />
      <div className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-white/50 rounded-br" />
      <span className="text-[10px] font-mono font-bold text-white/50 uppercase tracking-widest">{label}</span>
    </div>
  );
}

/* ────────────────── localStorage helpers ────────────────── */

function loadPref<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback; }
  catch { return fallback; }
}
function savePref(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* quota */ }
}

/* ────────────────── multi-camera helpers ────────────────── */

function CamStreamThumb({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.srcObject = stream;
    ref.current.play().catch(() => null);
  }, [stream]);
  return <video ref={ref} autoPlay muted playsInline className="w-full h-full object-cover" />;
}

function MultiCamCell({ source, index }: { source: CameraSource; index: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!ref.current || !source.stream) return;
    ref.current.srcObject = source.stream;
    ref.current.play().catch(() => null);
  }, [source.stream]);
  return (
    <div className="relative bg-[#0d0d0d] overflow-hidden">
      {source.stream ? (
        <video ref={ref} autoPlay muted playsInline className="w-full h-full object-cover" />
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" className="w-8 h-8 text-[#2e2e2e]">
            <path d="M15 10l4.553-2.069A1 1 0 0121 8.882v6.236a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/>
          </svg>
        </div>
      )}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent px-2 py-1.5 flex items-center justify-between">
        <span className="text-[9px] font-mono font-bold text-white/80 uppercase tracking-wider">Cam {index + 1}</span>
        <span className="flex items-center gap-1 text-[9px] font-mono font-bold text-[#22c55e]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] inline-block" />
          LIVE
        </span>
      </div>
    </div>
  );
}

/* ────────────────── VIDEO SOURCE ────────────────── */

const VIDEO_KEY = "educast:video-config";

function VideoSourcePanel({ isRecording }: { isRecording: boolean }) {
  const { cameras, selectedCameraId, cameraStream, setSelectedCamera, cameraSources } = useDevices();
  const saved = loadPref(VIDEO_KEY, { resolution: "1080p", fps: 30, colorProfile: "S-Log3 (Native)", hwEncoding: true });
  const [resolution, setResolution] = useState<Resolution>(saved.resolution as Resolution);
  const [fps, setFps]               = useState<FPS>(saved.fps as FPS);
  const [colorProfile, setColorProfile] = useState<string>(saved.colorProfile as string);
  const [hwEncoding, setHwEncoding] = useState<boolean>(saved.hwEncoding as boolean);
  const [camMode, setCamMode]       = useState<"single" | "multi">("single");
  const [addingCam, setAddingCam]   = useState<string | null>(null);
  const previewRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!previewRef.current || !cameraStream) return;
    previewRef.current.srcObject = cameraStream;
    previewRef.current.play().catch(console.error);
  }, [cameraStream]);

  const activeCam = cameras.find((c) => c.deviceId === selectedCameraId) ?? cameras[0];
  const activeSources = cameraSources.filter((s) => s.active);
  const gridCols = activeSources.length <= 1 ? 1 : activeSources.length <= 4 ? 2 : 3;

  async function toggleMultiCam(deviceId: string, label: string) {
    const existing = cameraSources.find((s) => s.deviceId === deviceId);
    if (existing) {
      removeCamSvc(deviceId);
    } else {
      setAddingCam(deviceId);
      try { await addCamSvc(deviceId, label); } catch { /* device busy or denied */ }
      setAddingCam(null);
    }
  }

  const configBlock = (
    <div className="mt-5 flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-5">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#444444] mb-2.5">Output Resolution</p>
          <SegButton
            value={resolution}
            options={[
              { id: "4k" as Resolution,    label: "4K Ultra" },
              { id: "1080p" as Resolution, label: "1080p HD" },
              { id: "720p" as Resolution,  label: "720p SD"  },
            ]}
            onChange={setResolution}
          />
        </div>
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#444444] mb-2.5">Color Profile</p>
          <select
            value={colorProfile}
            onChange={(e) => setColorProfile(e.target.value)}
            className="w-full bg-[#121212] border border-[#2e2e2e] rounded-lg px-3 py-2 text-[12px] font-mono text-[#dae2fd] focus:outline-none focus:border-[#c0c1ff]/40 cursor-pointer"
          >
            {["S-Log3 (Native)", "Rec.709", "HDR (HLG)", "Custom"].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-5">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#444444] mb-2.5">Frame Rate</p>
          <SegButton
            value={fps}
            options={[
              { id: 60 as FPS, label: "60 FPS" },
              { id: 30 as FPS, label: "30 FPS" },
              { id: 24 as FPS, label: "24 FPS" },
            ]}
            onChange={setFps}
          />
        </div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-mono font-bold text-[#908fa0]">Hardware Encoding</p>
            <p className="text-[10px] font-mono text-[#444444]">Use GPU (NVENC) for processing</p>
          </div>
          <Toggle value={hwEncoding} onChange={setHwEncoding} />
        </div>
      </div>
      <ConfigFooter
        onReset={() => { setResolution("1080p"); setFps(30); setColorProfile("S-Log3 (Native)"); setHwEncoding(true); savePref(VIDEO_KEY, { resolution: "1080p", fps: 30, colorProfile: "S-Log3 (Native)", hwEncoding: true }); }}
        onCancel={() => { const s = loadPref(VIDEO_KEY, { resolution: "1080p", fps: 30, colorProfile: "S-Log3 (Native)", hwEncoding: true }); setResolution(s.resolution as Resolution); setFps(s.fps as FPS); setColorProfile(s.colorProfile as string); setHwEncoding(s.hwEncoding as boolean); }}
        onSave={() => savePref(VIDEO_KEY, { resolution, fps, colorProfile, hwEncoding })}
      />
    </div>
  );

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-0">

      {/* ── Mode switcher ── */}
      <div className="flex items-center gap-3 mb-5 shrink-0">
        <div className="flex gap-1 p-1 rounded-xl bg-[#1a1a1a] border border-[#2a2a2a]">
          <button
            onClick={() => setCamMode("single")}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-[11px] font-mono font-bold transition-all ${
              camMode === "single"
                ? "bg-[#c0c1ff]/15 border border-[#c0c1ff]/30 text-[#c0c1ff]"
                : "text-[#444444] hover:text-[#908fa0]"
            }`}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="w-3.5 h-3.5">
              <rect x="1" y="3" width="10" height="8" rx="1.5"/>
              <path d="M11 6l4-2v6l-4-2"/>
            </svg>
            Single
          </button>
          <button
            onClick={() => setCamMode("multi")}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-[11px] font-mono font-bold transition-all ${
              camMode === "multi"
                ? "bg-[#c0c1ff]/15 border border-[#c0c1ff]/30 text-[#c0c1ff]"
                : "text-[#444444] hover:text-[#908fa0]"
            }`}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="w-3.5 h-3.5">
              <rect x="1" y="1" width="6" height="5" rx="1"/>
              <rect x="9" y="1" width="6" height="5" rx="1"/>
              <rect x="1" y="8" width="6" height="5" rx="1"/>
              <rect x="9" y="8" width="6" height="5" rx="1"/>
            </svg>
            Multi-Camera
          </button>
        </div>
        {camMode === "multi" && activeSources.length > 0 && (
          <span className="flex items-center gap-1.5 text-[10px] font-mono font-bold text-[#22c55e]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] inline-block animate-pulse" />
            {activeSources.length} cam{activeSources.length !== 1 ? "s" : ""} compositing
          </span>
        )}
        {camMode === "multi" && activeSources.length === 0 && (
          <span className="text-[10px] font-mono text-[#444444]">Enable cameras from the list below</span>
        )}
      </div>

      <div className="flex gap-6 flex-1 min-h-0">

        {/* ── Left: device list ── */}
        <div className="w-[380px] shrink-0 flex flex-col gap-4 overflow-y-auto">
          <SectionLabel>{camMode === "multi" ? "Select Cameras for Composite" : "Connected Hardware"}</SectionLabel>

          <div className="flex flex-col gap-3">
            {cameras.length > 0 ? cameras.map((cam, i) => {
              const label = cam.label || `Camera ${i + 1}`;

              if (camMode === "single") {
                const isActive = cam.deviceId === (selectedCameraId ?? cameras[0]?.deviceId);
                return (
                  <button
                    key={cam.deviceId}
                    onClick={() => setSelectedCamera(cam.deviceId)}
                    className={`flex gap-3 p-3 rounded-xl border text-left transition-all ${
                      isActive ? "bg-[#121212] border-[#c0c1ff]/25" : "border-[#2a2a2a] hover:border-[#2e2e2e]"
                    }`}
                  >
                    <div className="w-[110px] h-[66px] rounded-lg bg-[#161616] border border-[#2e2e2e] overflow-hidden shrink-0 flex items-center justify-center relative">
                      {isActive && cameraStream ? (
                        <video autoPlay muted playsInline ref={isActive ? previewRef : undefined} className="w-full h-full object-cover" />
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" className="w-7 h-7 text-[#2e2e2e]">
                          <path d="M15 10l4.553-2.069A1 1 0 0121 8.882v6.236a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/>
                        </svg>
                      )}
                      {isActive && isRecording && (
                        <span className="absolute top-1 left-1 text-[8px] font-mono font-bold text-white bg-[#ff516a] px-1.5 py-0.5 rounded">REC</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                      <div>
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-[13px] font-bold text-[#dae2fd] truncate">{label.split("(")[0].trim()}</span>
                          <span className={`text-[9px] font-mono font-bold shrink-0 ml-2 ${isActive ? "text-[#22c55e]" : "text-[#444444]"}`}>
                            {isActive ? <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] inline-block" />ACTIVE</span> : "STANDBY"}
                          </span>
                        </div>
                        <p className="text-[10px] font-mono text-[#444444] truncate">{label}</p>
                      </div>
                      <div className="flex items-center justify-between mt-1">
                        <span className={`flex items-center gap-1 text-[10px] font-mono ${isActive ? "text-[#22c55e]" : "text-[#444444]"}`}>
                          <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="w-3 h-3">
                            {isActive ? <><circle cx="6" cy="6" r="4"/><path d="M4 6l1.5 1.5L8 4"/></> : <circle cx="6" cy="6" r="4"/>}
                          </svg>
                          {isActive ? "Enabled" : "Disabled"}
                        </span>
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="w-3.5 h-3.5 text-[#2e2e2e]">
                          <path d="M3 4h10M3 8h10M3 12h10"/>
                        </svg>
                      </div>
                    </div>
                  </button>
                );
              }

              /* ── Multi-cam card ── */
              const isEnabled = cameraSources.some((s) => s.deviceId === cam.deviceId);
              const isLoading = addingCam === cam.deviceId;
              const camIndex  = cameraSources.findIndex((s) => s.deviceId === cam.deviceId);
              const srcStream = cameraSources.find((s) => s.deviceId === cam.deviceId)?.stream ?? null;

              return (
                <button
                  key={cam.deviceId}
                  onClick={() => !isLoading && toggleMultiCam(cam.deviceId, label)}
                  className={`flex gap-3 p-3 rounded-xl border text-left transition-all ${
                    isEnabled ? "bg-[#121212] border-[#c0c1ff]/25" : "border-[#2a2a2a] hover:border-[#2e2e2e]"
                  }`}
                >
                  <div className="w-[110px] h-[66px] rounded-lg bg-[#161616] border border-[#2e2e2e] overflow-hidden shrink-0 flex items-center justify-center relative">
                    {isLoading ? (
                      <div className="w-5 h-5 border-2 border-[#c0c1ff]/30 border-t-[#c0c1ff] rounded-full animate-spin" />
                    ) : isEnabled && srcStream ? (
                      <CamStreamThumb stream={srcStream} />
                    ) : (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" className="w-7 h-7 text-[#2e2e2e]">
                        <path d="M15 10l4.553-2.069A1 1 0 0121 8.882v6.236a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/>
                      </svg>
                    )}
                    {isEnabled && (
                      <span className="absolute top-1 left-1 text-[8px] font-mono font-bold text-white bg-[#c0c1ff]/80 px-1.5 py-0.5 rounded">
                        CAM {camIndex + 1}
                      </span>
                    )}
                    {isEnabled && isRecording && (
                      <span className="absolute top-1 right-1 text-[8px] font-mono font-bold text-white bg-[#ff516a] px-1.5 py-0.5 rounded">REC</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="text-[13px] font-bold text-[#dae2fd] truncate">{label.split("(")[0].trim()}</span>
                        <span className={`text-[9px] font-mono font-bold shrink-0 ml-2 ${isEnabled ? "text-[#c0c1ff]" : "text-[#444444]"}`}>
                          {isLoading ? "LOADING…" : isEnabled ? "ENABLED" : "OFF"}
                        </span>
                      </div>
                      <p className="text-[10px] font-mono text-[#444444] truncate">{label}</p>
                    </div>
                    <div className="flex items-center justify-between mt-1">
                      <span className={`text-[10px] font-mono ${isEnabled ? "text-[#c0c1ff]/60" : "text-[#444444]"}`}>
                        {isLoading ? "Starting stream…" : isEnabled ? `Slot ${camIndex + 1} of composite` : "Click to add to composite"}
                      </span>
                      <Toggle value={isEnabled} onChange={() => !isLoading && toggleMultiCam(cam.deviceId, label)} />
                    </div>
                  </div>
                </button>
              );
            }) : (
              <div className="flex flex-col items-center gap-3 py-8 text-center border border-[#2a2a2a] rounded-xl">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" className="w-8 h-8 text-[#2e2e2e]">
                  <path d="M15 10l4.553-2.069A1 1 0 0121 8.882v6.236a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/>
                </svg>
                <p className="text-[11px] font-mono text-[#444444]">No cameras detected</p>
              </div>
            )}

            {/* Disconnected placeholder — single mode only */}
            {camMode === "single" && (
              <div className="flex gap-3 p-3 rounded-xl border border-[#2a2a2a]">
                <div className="w-[110px] h-[66px] rounded-lg bg-[#161616] border border-[#2a2a2a] shrink-0 flex items-center justify-center">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="w-6 h-6 text-[#2e2e2e]">
                    <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                  </svg>
                </div>
                <div className="flex-1 flex flex-col justify-between py-0.5">
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-[13px] font-bold text-[#908fa0]">Secondary</span>
                      <span className="text-[9px] font-mono font-bold text-[#ff516a] flex items-center gap-1">
                        <svg viewBox="0 0 10 10" fill="none" className="w-2.5 h-2.5"><circle cx="5" cy="5" r="4" stroke="#ff516a" strokeWidth="1.2"/><path d="M5 3v2.5" stroke="#ff516a" strokeWidth="1.2" strokeLinecap="round"/><circle cx="5" cy="7" r="0.5" fill="#ff516a"/></svg>
                        DISCONNECTED
                      </span>
                    </div>
                    <p className="text-[10px] font-mono text-[#444444]">Cam Link 4K • No Signal</p>
                  </div>
                  <button className="text-left mt-1">
                    <span className="text-[10px] font-mono text-[#908fa0] bg-[#121212] border border-[#2e2e2e] rounded px-2.5 py-1 hover:border-[#444444] transition-colors">
                      Re-scan Port
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Right: preview + config ── */}
        <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-y-auto">

          {camMode === "single" ? (
            <>
              {/* Single-cam preview */}
              <div className="relative bg-[#161616] rounded-2xl overflow-hidden border border-[#2e2e2e] aspect-video w-full shrink-0">
                {cameraStream ? (
                  <video autoPlay muted playsInline className="w-full h-full object-cover" ref={previewRef} />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="0.8" strokeLinecap="round" className="w-20 h-20 text-[#2a2a2a]">
                      <path d="M15 10l4.553-2.069A1 1 0 0121 8.882v6.236a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/>
                    </svg>
                  </div>
                )}
                <CropOverlay label="Crop Area 16:9" />
                <div className="absolute bottom-0 left-0 right-0 bg-black/60 backdrop-blur-sm flex items-center justify-between px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" className="w-3.5 h-3.5 text-[#dae2fd]">
                      <rect x="1" y="4" width="10" height="8" rx="1.5" /><path d="M11 7l4-2v6l-4-2"/>
                    </svg>
                    <span className="text-[11px] font-mono text-[#dae2fd]">
                      {activeCam ? (activeCam.label || "Main Camera") : "No Signal"} — Sony A7IV
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[9px] font-mono text-[#444444] uppercase tracking-widest">Bitrate</span>
                    <span className="text-[10px] font-mono font-bold text-[#dae2fd]">24.5 Mbps</span>
                  </div>
                </div>
              </div>
              {configBlock}
              <VirtualBackgroundPicker />
            </>
          ) : (
            <>
              {/* Multi-cam composite preview */}
              <div className="relative bg-[#161616] rounded-2xl overflow-hidden border border-[#2e2e2e] aspect-video w-full shrink-0">
                {activeSources.length > 0 ? (
                  <div
                    className="w-full h-full grid"
                    style={{ gridTemplateColumns: `repeat(${gridCols}, 1fr)`, gap: "2px" }}
                  >
                    {activeSources.map((src, i) => (
                      <MultiCamCell key={src.deviceId} source={src} index={i} />
                    ))}
                  </div>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-3">
                    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" className="w-16 h-16 text-[#2a2a2a]">
                      <rect x="2"  y="2"  width="20" height="20" rx="3"/>
                      <rect x="26" y="2"  width="20" height="20" rx="3"/>
                      <rect x="2"  y="26" width="20" height="20" rx="3"/>
                      <rect x="26" y="26" width="20" height="20" rx="3"/>
                    </svg>
                    <p className="text-[11px] font-mono text-[#2e2e2e]">No cameras in composite</p>
                    <p className="text-[10px] font-mono text-[#2a2a2a]">Toggle cameras from the list to build your grid</p>
                  </div>
                )}
                <div className="absolute bottom-0 left-0 right-0 bg-black/60 backdrop-blur-sm flex items-center justify-between px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" className="w-3.5 h-3.5 text-[#dae2fd]">
                      <rect x="1" y="1" width="6" height="6" rx="1"/><rect x="9" y="1" width="6" height="6" rx="1"/>
                      <rect x="1" y="9" width="6" height="6" rx="1"/><rect x="9" y="9" width="6" height="6" rx="1"/>
                    </svg>
                    <span className="text-[11px] font-mono text-[#dae2fd]">
                      Multi-Camera Composite — {activeSources.length} source{activeSources.length !== 1 ? "s" : ""}
                    </span>
                  </div>
                  <span className="text-[9px] font-mono text-[#444444] uppercase tracking-widest">
                    {activeSources.length > 0
                      ? `${gridCols}×${Math.ceil(activeSources.length / gridCols)} GRID`
                      : "IDLE"}
                  </span>
                </div>
              </div>

              {/* Composite slot summary */}
              {activeSources.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 shrink-0">
                  {activeSources.map((src, i) => (
                    <div key={src.deviceId} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1a1a1a] border border-[#2a2a2a]">
                      <span className="w-4 h-4 rounded bg-[#c0c1ff]/20 border border-[#c0c1ff]/30 flex items-center justify-center text-[8px] font-mono font-bold text-[#c0c1ff]">{i + 1}</span>
                      <span className="text-[10px] font-mono text-[#908fa0] max-w-[120px] truncate">{src.label || `Camera ${i + 1}`}</span>
                      <button
                        onClick={() => removeCamSvc(src.deviceId)}
                        className="text-[#444444] hover:text-[#ff516a] transition-colors ml-0.5"
                        title="Remove from composite"
                      >
                        <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="w-2.5 h-2.5">
                          <path d="M2 2l6 6M8 2l-6 6"/>
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {configBlock}
              <VirtualBackgroundPicker />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ────────────────── DISPLAY SOURCE ────────────────── */

const DISPLAY_KEY = "educast:display-config";

function DisplaySourcePanel() {
  const { screenStream, setScreenStream } = useDevices();
  const savedD = loadPref(DISPLAY_KEY, { resolution: "1080p", fps: 30, colorMode: "full", showCursor: true });
  const [resolution, setResolution] = useState<Resolution>(savedD.resolution as Resolution);
  const [fps, setFps]               = useState<FPS>(savedD.fps as FPS);
  const [colorMode, setColorMode]   = useState<"full" | "grayscale">(savedD.colorMode as "full" | "grayscale");
  const [showCursor, setShowCursor] = useState<boolean>(savedD.showCursor as boolean);
  const previewRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!previewRef.current || !screenStream) return;
    previewRef.current.srcObject = screenStream;
    previewRef.current.play().catch(console.error);
  }, [screenStream]);

  async function toggleCapture() {
    if (screenStream) {
      stopStream(screenStream);
      setScreenStream(null);
    } else {
      const stream = await (await import("../../services/capture")).getScreenStream().catch(() => null);
      if (stream) setScreenStream(stream);
    }
  }

  const displays = [
    { id: "primary", label: "Primary Display", sub: "2560 × 1440 @ 60Hz", active: !!screenStream },
    { id: "window",  label: "Window Capture",  sub: "Application Window",  active: false         },
  ];

  return (
    <div className="flex gap-6 flex-1 min-h-0">

      {/* Left */}
      <div className="w-[380px] shrink-0 flex flex-col gap-4 overflow-y-auto">
        <SectionLabel>Connected Displays</SectionLabel>

        <div className="flex flex-col gap-3">
          {displays.map((d) => (
            <div
              key={d.id}
              className={`flex gap-3 p-3 rounded-xl border transition-all ${
                d.active ? "bg-[#121212] border-[#c0c1ff]/25" : "border-[#2a2a2a]"
              }`}
            >
              <div className="w-[110px] h-[66px] rounded-lg bg-[#161616] border border-[#2e2e2e] shrink-0 flex items-center justify-center overflow-hidden">
                {d.active && screenStream ? (
                  <video ref={previewRef} autoPlay muted playsInline className="w-full h-full object-cover" />
                ) : (
                  <span className="material-symbols-outlined text-[#2e2e2e]" style={{ fontSize: 28 }}>
                    {d.id === "primary" ? "monitor" : "window"}
                  </span>
                )}
              </div>
              <div className="flex-1 flex flex-col justify-between py-0.5">
                <div>
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-[13px] font-bold text-[#dae2fd]">{d.label}</span>
                    <span className={`text-[9px] font-mono font-bold ${d.active ? "text-[#22c55e]" : "text-[#444444]"}`}>
                      {d.active ? (
                        <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] inline-block" />ACTIVE</span>
                      ) : "STANDBY"}
                    </span>
                  </div>
                  <p className="text-[10px] font-mono text-[#444444]">{d.sub}</p>
                </div>
                {d.id === "primary" && (
                  <button
                    onClick={toggleCapture}
                    className={`mt-1 text-left text-[10px] font-mono font-bold px-2.5 py-1 rounded border transition-all ${
                      screenStream
                        ? "border-[#ff516a]/40 text-[#ff516a] bg-[#ff516a]/10 hover:bg-[#ff516a]/20"
                        : "border-[#2e2e2e] text-[#908fa0] bg-[#121212] hover:border-[#444444]"
                    }`}
                  >
                    {screenStream ? "Stop Capture" : "Start Capture"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right */}
      <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-y-auto">
        <div className="relative bg-[#161616] rounded-2xl overflow-hidden border border-[#2e2e2e] aspect-video w-full shrink-0">
          {screenStream ? (
            <video ref={previewRef} autoPlay muted playsInline className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3">
              <span className="material-symbols-outlined text-[#2a2a2a]" style={{ fontSize: 64 }}>monitor</span>
              <p className="text-[11px] font-mono text-[#2e2e2e]">No capture source active</p>
            </div>
          )}
          <CropOverlay label="Capture Region" />
          <div className="absolute bottom-0 left-0 right-0 bg-black/60 backdrop-blur-sm flex items-center justify-between px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#dae2fd]" style={{ fontSize: 14 }}>monitor</span>
              <span className="text-[11px] font-mono text-[#dae2fd]">Primary Display — 2560×1440</span>
            </div>
            <span className="text-[9px] font-mono text-[#444444] uppercase">{screenStream ? "LIVE" : "IDLE"}</span>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-5">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#444444] mb-2.5">Capture Resolution</p>
              <SegButton value={resolution} options={[{id:"4k" as Resolution,label:"4K"},{id:"1080p" as Resolution,label:"1080p"},{id:"720p" as Resolution,label:"720p"}]} onChange={setResolution} />
            </div>
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#444444] mb-2.5">Frame Rate</p>
              <SegButton value={fps} options={[{id:60 as FPS,label:"60 FPS"},{id:30 as FPS,label:"30 FPS"},{id:24 as FPS,label:"24 FPS"}]} onChange={setFps} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-5">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#444444] mb-2.5">Color Mode</p>
              <SegButton value={colorMode} options={[{id:"full" as "full",label:"Full Color"},{id:"grayscale" as "grayscale",label:"Grayscale"}]} onChange={setColorMode} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-mono font-bold text-[#908fa0]">Show Cursor</p>
                <p className="text-[10px] font-mono text-[#444444]">Include mouse pointer in capture</p>
              </div>
              <Toggle value={showCursor} onChange={setShowCursor} />
            </div>
          </div>
          <ConfigFooter
            onReset={() => { setResolution("1080p"); setFps(30); setColorMode("full"); setShowCursor(true); savePref(DISPLAY_KEY, { resolution: "1080p", fps: 30, colorMode: "full", showCursor: true }); }}
            onCancel={() => { const s = loadPref(DISPLAY_KEY, { resolution: "1080p", fps: 30, colorMode: "full", showCursor: true }); setResolution(s.resolution as Resolution); setFps(s.fps as FPS); setColorMode(s.colorMode as "full" | "grayscale"); setShowCursor(s.showCursor as boolean); }}
            onSave={() => savePref(DISPLAY_KEY, { resolution, fps, colorMode, showCursor })}
          />
        </div>
      </div>
    </div>
  );
}

/* ────────────────── AUDIO SOURCE ────────────────── */

function AudioMeter({ level }: { level: number }) {
  const bars = 32;
  const active = Math.round(level * bars);
  return (
    <div className="flex gap-[3px] items-end h-full">
      {Array.from({ length: bars }).map((_, i) => {
        const isActive = i < active;
        const h = 20 + ((i / bars) * 80);
        const color = i >= bars - 5 ? "#ef4444" : i >= bars - 10 ? "#fbbf24" : "#22c55e";
        return (
          <div key={i} style={{ width: 6, height: `${h}%`, backgroundColor: isActive ? color : "#111827", borderRadius: 2, flexShrink: 0, transition: "background-color 80ms" }} />
        );
      })}
    </div>
  );
}

const AUDIO_KEY = "educast:audio-config";

function AudioSourcePanel() {
  const { microphones, selectedMicId, setSelectedMic } = useDevices();
  const savedA = loadPref(AUDIO_KEY, { sampleRate: "48kHz", channels: "stereo", bitDepth: "24bit", noiseSuppression: true, echoCancellation: true });
  const [sampleRate, setSampleRate]           = useState<"48kHz" | "44.1kHz">(savedA.sampleRate as "48kHz" | "44.1kHz");
  const [channels, setChannels]               = useState<"stereo" | "mono">(savedA.channels as "stereo" | "mono");
  const [bitDepth, setBitDepth]               = useState<"24bit" | "16bit">(savedA.bitDepth as "24bit" | "16bit");
  const [noiseSuppression, setNoiseSuppression] = useState<boolean>(savedA.noiseSuppression as boolean);
  const [echoCancellation, setEchoCancellation] = useState<boolean>(savedA.echoCancellation as boolean);
  const [level, setLevel]                     = useState(0.55);

  useEffect(() => {
    if (!selectedMicId) return;
    const id = setInterval(() => setLevel(0.35 + Math.random() * 0.55), 100);
    return () => clearInterval(id);
  }, [selectedMicId]);

  const activeMic = microphones.find((m) => m.deviceId === selectedMicId) ?? microphones[0];

  return (
    <div className="flex gap-6 flex-1 min-h-0">

      {/* Left */}
      <div className="w-[380px] shrink-0 flex flex-col gap-4 overflow-y-auto">
        <SectionLabel>Connected Audio Devices</SectionLabel>

        <div className="flex flex-col gap-3">
          {microphones.length > 0 ? microphones.map((mic, i) => {
            const isActive = mic.deviceId === (selectedMicId ?? microphones[0]?.deviceId);
            const label = mic.label || `Microphone ${i + 1}`;
            return (
              <button
                key={mic.deviceId}
                onClick={() => setSelectedMic(mic.deviceId)}
                className={`flex gap-3 p-3 rounded-xl border text-left transition-all ${
                  isActive ? "bg-[#121212] border-[#c0c1ff]/25" : "border-[#2a2a2a] hover:border-[#2e2e2e]"
                }`}
              >
                <div className="w-[110px] h-[66px] rounded-lg bg-[#161616] border border-[#2e2e2e] shrink-0 flex items-center justify-center overflow-hidden px-2">
                  {isActive ? (
                    <div className="w-full h-full py-2">
                      <AudioMeter level={level} />
                    </div>
                  ) : (
                    <span className="material-symbols-outlined text-[#2e2e2e]" style={{ fontSize: 28 }}>mic</span>
                  )}
                </div>
                <div className="flex-1 flex flex-col justify-between py-0.5">
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-[13px] font-bold text-[#dae2fd] truncate">{label.split("(")[0].trim()}</span>
                      <span className={`text-[9px] font-mono font-bold shrink-0 ml-2 ${isActive ? "text-[#22c55e]" : "text-[#444444]"}`}>
                        {isActive ? <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] inline-block" />ACTIVE</span> : "STANDBY"}
                      </span>
                    </div>
                    <p className="text-[10px] font-mono text-[#444444] truncate">{label}</p>
                  </div>
                  <span className="flex items-center gap-1 text-[10px] font-mono text-[#444444] mt-1">
                    <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="w-3 h-3"><circle cx="6" cy="6" r="4"/>{isActive && <path d="M4 6l1.5 1.5L8 4"/>}</svg>
                    {isActive ? "Enabled" : "Disabled"}
                  </span>
                </div>
              </button>
            );
          }) : (
            <div className="flex flex-col items-center gap-3 py-8 border border-[#2a2a2a] rounded-xl">
              <span className="material-symbols-outlined text-[#2e2e2e]" style={{ fontSize: 36 }}>mic_off</span>
              <p className="text-[11px] font-mono text-[#444444]">No audio devices detected</p>
            </div>
          )}
        </div>
      </div>

      {/* Right */}
      <div className="flex-1 flex flex-col min-h-0 min-w-0 overflow-y-auto">
        {/* Level visualizer */}
        <div className="relative bg-[#161616] rounded-2xl overflow-hidden border border-[#2e2e2e] w-full shrink-0" style={{ height: 280 }}>
          <div className="absolute inset-0 px-8 py-6">
            <AudioMeter level={level} />
          </div>
          <div className="absolute bottom-0 left-0 right-0 bg-black/60 backdrop-blur-sm flex items-center justify-between px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#dae2fd]" style={{ fontSize: 14 }}>mic</span>
              <span className="text-[11px] font-mono text-[#dae2fd]">
                {activeMic ? (activeMic.label?.split("(")[0].trim() || "Microphone") : "No Device"} — 48kHz
              </span>
            </div>
            <span className="text-[9px] font-mono text-[#444444] uppercase">
              {selectedMicId ? "LIVE" : "IDLE"}
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-5">
          <div className="grid grid-cols-3 gap-4">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#444444] mb-2.5">Sample Rate</p>
              <SegButton value={sampleRate} options={[{id:"48kHz" as "48kHz",label:"48 kHz"},{id:"44.1kHz" as "44.1kHz",label:"44.1 kHz"}]} onChange={setSampleRate} />
            </div>
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#444444] mb-2.5">Bit Depth</p>
              <SegButton value={bitDepth} options={[{id:"24bit" as "24bit",label:"24-bit"},{id:"16bit" as "16bit",label:"16-bit"}]} onChange={setBitDepth} />
            </div>
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#444444] mb-2.5">Channels</p>
              <SegButton value={channels} options={[{id:"stereo" as "stereo",label:"Stereo"},{id:"mono" as "mono",label:"Mono"}]} onChange={setChannels} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-5">
            <div className="flex items-center justify-between p-3 border border-[#2a2a2a] rounded-xl">
              <div>
                <p className="text-[11px] font-mono font-bold text-[#908fa0]">Noise Suppression</p>
                <p className="text-[10px] font-mono text-[#444444]">AI-powered background removal</p>
              </div>
              <Toggle value={noiseSuppression} onChange={setNoiseSuppression} />
            </div>
            <div className="flex items-center justify-between p-3 border border-[#2a2a2a] rounded-xl">
              <div>
                <p className="text-[11px] font-mono font-bold text-[#908fa0]">Echo Cancellation</p>
                <p className="text-[10px] font-mono text-[#444444]">Remove echo and feedback</p>
              </div>
              <Toggle value={echoCancellation} onChange={setEchoCancellation} />
            </div>
          </div>
          <ConfigFooter
            onReset={() => { setSampleRate("48kHz"); setBitDepth("24bit"); setChannels("stereo"); setNoiseSuppression(true); setEchoCancellation(true); savePref(AUDIO_KEY, { sampleRate: "48kHz", channels: "stereo", bitDepth: "24bit", noiseSuppression: true, echoCancellation: true }); }}
            onCancel={() => { const s = loadPref(AUDIO_KEY, { sampleRate: "48kHz", channels: "stereo", bitDepth: "24bit", noiseSuppression: true, echoCancellation: true }); setSampleRate(s.sampleRate as "48kHz" | "44.1kHz"); setBitDepth(s.bitDepth as "24bit" | "16bit"); setChannels(s.channels as "stereo" | "mono"); setNoiseSuppression(s.noiseSuppression as boolean); setEchoCancellation(s.echoCancellation as boolean); }}
            onSave={() => savePref(AUDIO_KEY, { sampleRate, channels, bitDepth, noiseSuppression, echoCancellation })}
          />
        </div>
      </div>
    </div>
  );
}

/* ────────────────── ROOT ────────────────── */

export default function SourcesPanel() {
  const [tab, setTab] = useState<SourceTab>("video");
  const { state } = useRecording();
  const isRecording = state === "recording";
  const { title, sub } = TAB_META[tab];

  return (
    <div className="flex flex-col h-full bg-[#0d0d0d] overflow-hidden">

      {/* Inner tab nav */}
      <div className="flex items-center gap-1 px-7 pt-6 shrink-0 border-b border-[#2e2e2e] pb-0">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-3 text-[11px] font-mono font-bold border-b-2 transition-all ${
              tab === t.id
                ? "border-[#c0c1ff] text-[#c0c1ff]"
                : "border-transparent text-[#444444] hover:text-[#908fa0]"
            }`}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col overflow-hidden px-7 pt-7 pb-5 min-h-0">
        <PageHeader title={title} sub={sub} />

        {tab === "video"   && <VideoSourcePanel   isRecording={isRecording} />}
        {tab === "display" && <DisplaySourcePanel />}
        {tab === "audio"   && <AudioSourcePanel />}
      </div>
    </div>
  );
}
