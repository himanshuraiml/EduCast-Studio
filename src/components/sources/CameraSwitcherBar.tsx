import { useEffect, useRef } from "react";
import { useDevices } from "../../store/useDevices";
import { switchCamera } from "../../services/multiCamera";
import type { CameraSource } from "../../types";

function CamThumb({ source, index, isActive, onClick }: {
  source: CameraSource;
  index: number;
  isActive: boolean;
  onClick: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!videoRef.current || !source.stream) return;
    videoRef.current.srcObject = source.stream;
    videoRef.current.play().catch(() => null);
  }, [source.stream]);

  return (
    <button
      onClick={onClick}
      className={`relative flex-shrink-0 rounded-lg overflow-hidden border-2 transition-all duration-150 group ${
        isActive
          ? "border-[#ff516a] shadow-[0_0_12px_rgba(255,81,106,0.5)]"
          : "border-[#2e2e2e] hover:border-[#c0c1ff]/60"
      }`}
      style={{ width: 120, height: 68 }}
      title={`Cut to ${source.label || `Camera ${index + 1}`} (Alt+${index + 1})`}
    >
      {source.stream ? (
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full bg-[#161616] flex items-center justify-center">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" className="w-6 h-6 text-[#2e2e2e]">
            <path d="M15 10l4.553-2.069A1 1 0 0121 8.882v6.236a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/>
          </svg>
        </div>
      )}

      {/* Keyboard number badge */}
      <div className="absolute top-1 left-1 w-4 h-4 rounded bg-black/70 flex items-center justify-center">
        <span className="text-[9px] font-mono font-bold text-white/70">{index + 1}</span>
      </div>

      {/* ON AIR badge */}
      {isActive ? (
        <div className="absolute top-1 right-1 flex items-center gap-0.5 bg-[#ff516a] px-1.5 py-0.5 rounded">
          <span className="w-1 h-1 rounded-full bg-white animate-pulse" />
          <span className="text-[7px] font-mono font-bold text-white tracking-wide">ON AIR</span>
        </div>
      ) : (
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
          <span className="opacity-0 group-hover:opacity-100 transition-opacity text-[9px] font-mono font-bold text-white uppercase tracking-widest bg-black/60 px-2 py-1 rounded">
            CUT
          </span>
        </div>
      )}

      {/* Camera label */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 py-1">
        <span className="text-[8px] font-mono text-white/70 truncate block">
          {source.label ? source.label.split("(")[0].trim() : `Cam ${index + 1}`}
        </span>
      </div>
    </button>
  );
}

export default function CameraSwitcherBar() {
  const { cameraSources, activeCameraSourceId } = useDevices();

  // Keyboard shortcuts: Alt+1–9 cuts to camera N (1–5 are reserved for layout switching)
  useEffect(() => {
    if (cameraSources.length < 2) return;
    const handler = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const idx = parseInt(e.key, 10) - 1;
      if (idx >= 0 && idx < cameraSources.length) {
        e.preventDefault();
        switchCamera(cameraSources[idx].deviceId);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [cameraSources]);

  if (cameraSources.length < 2) return null;

  return (
    <div className="absolute bottom-0 left-0 right-0 z-20 pointer-events-none">
      {/* Gradient fade */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />

      <div className="relative pointer-events-auto px-4 pb-3 pt-8">
        {/* Switcher label */}
        <div className="flex items-center gap-2 mb-2">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#ff516a] animate-pulse" />
            <span className="text-[9px] font-mono font-bold text-white/60 uppercase tracking-[0.2em]">
              Camera Switcher
            </span>
          </div>
          <div className="flex-1 h-px bg-white/10" />
          <span className="text-[8px] font-mono text-white/30">Alt+1–{Math.min(cameraSources.length, 9)} to cut</span>
        </div>

        {/* Camera thumbnails */}
        <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
          {cameraSources.map((src, i) => (
            <CamThumb
              key={src.deviceId}
              source={src}
              index={i}
              isActive={src.deviceId === activeCameraSourceId}
              onClick={() => switchCamera(src.deviceId)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
