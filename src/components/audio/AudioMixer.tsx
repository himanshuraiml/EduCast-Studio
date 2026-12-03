import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import "../studio/studio.css";
import "../studio/studio-chrome.css";
import {
  useAudioMixer,
  useAudioPolling,
  faderToVolume,
  volumeToFader,
  volumeToDb,
} from "../../store/useAudioMixer";
import { useRecording } from "../../store/useRecording";
import { listAudioDevices, type AudioDevice } from "../../services/nativeDevices";
import type { AudioInputInfo } from "../../types";

const SEGMENTS = 28;
const MAX_EXTRA_INPUTS = 3;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const segTier = (i: number) => (i >= SEGMENTS - 4 ? "warn" : "ok");
const formatGain = (v: number) => {
  const db = volumeToDb(v);
  return db === -Infinity ? "-∞ dB" : `${db > -0.05 ? "0" : db.toFixed(0)} dB`;
};

function HorizontalFader({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (p: number) => void;
  label: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);

  const fromPointer = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return value;
    const { left, width } = el.getBoundingClientRect();
    return clamp01((clientX - left) / (width || 1));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    onChange(fromPointer(e.clientX));
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons === 0) return;
    onChange(fromPointer(e.clientX));
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowRight") onChange(clamp01(value + 0.05));
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") onChange(clamp01(value - 0.05));
    else if (e.key === "Home") onChange(1);
    else if (e.key === "End") onChange(0);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      ref={trackRef}
      className="am-fader"
      role="slider"
      tabIndex={0}
      aria-label={`${label} volume`}
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onChange(1)}
      title={`Gain ${formatGain(value * value * value)} — drag to adjust, double-click for 0 dB`}
    >
      <div className="am-fader-fill" style={{ width: `${value * 100}%` }} />
      <div className="am-fader-handle" style={{ left: `${value * 100}%` }} />
    </div>
  );
}

interface StripProps {
  input: AudioInputInfo;
  locked: boolean;
  /** Overrides the default mute handler (mic mute goes through the workspace for its toast). */
  onToggleMute?: () => void;
}

const ChannelStrip = memo(function ChannelStrip({ input, locked, onToggleMute }: StripProps) {
  const { id, kind, label, volume, muted } = input;
  const setVolume = useAudioMixer((s) => s.setVolume);
  const setMuted = useAudioMixer((s) => s.setMuted);
  const remove = useAudioMixer((s) => s.remove);
  const segRefs = useRef<Array<HTMLDivElement | null>>([]);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const litRef = useRef(0);
  const dbRef = useRef<HTMLSpanElement>(null);

  // Meter segments are toggled straight on the DOM: no React render per tick.
  useEffect(() => {
    const apply = () => {
      const reading = useAudioMixer.getState().levels[id];
      const ok = useAudioMixer.getState().levelsOk && !!reading;
      if (dbRef.current) {
        const txt = !ok || mutedRef.current ? "—" : reading.db <= -60 ? "-∞" : `${Math.round(reading.db)}`;
        if (dbRef.current.textContent !== txt) dbRef.current.textContent = txt;
      }
      const frac = mutedRef.current || !ok ? 0 : clamp01((reading.db + 60) / 60);
      const lit = Math.round(frac * SEGMENTS);
      if (lit === litRef.current) return;
      litRef.current = lit;
      for (let i = 0; i < SEGMENTS; i++) segRefs.current[i]?.classList.toggle("on", i < lit);
    };
    apply();
    return useAudioMixer.subscribe((s, prev) => {
      if (s.levels !== prev.levels || s.levelsOk !== prev.levelsOk) apply();
    });
  }, [id, muted]);

  const fader = volumeToFader(volume);
  const onFader = useCallback((p: number) => setVolume(id, faderToVolume(p)), [id, setVolume]);
  const isBuiltIn = kind === "mic" || kind === "system";
  const sub = kind === "mic" ? "Primary Input" : kind === "system" ? "Computer Playback" : "Extra Input";
  const muteTitle = id === "mic" ? "Toggle Mic Mute (Shift+M)" : `Toggle ${label} mute`;

  return (
    <div className={`am-card ${muted ? "is-muted" : ""}`} data-input-id={id}>
      <div className="am-head">
        <svg className="am-icon" viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {kind === "system" ? (
            <>
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <path d="M15.5 8.5a5 5 0 0 1 0 7" />
            </>
          ) : (
            <>
              <rect x="9" y="2" width="6" height="12" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v4" />
            </>
          )}
        </svg>
        <span className="am-name truncate" title={`${label} · ${sub}`}>{label}</span>
        <span className="am-db"><span ref={dbRef}>—</span> dB</span>
      </div>

      <div className="am-meter" aria-hidden="true">
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <div
            key={i}
            ref={(el) => {
              segRefs.current[i] = el;
            }}
            className={`am-seg seg-${segTier(i)}`}
          />
        ))}
      </div>

      <div className="am-controls">
        <button
          className={`mute-btn am-mute ${muted ? "is-muted" : ""}`}
          onClick={onToggleMute ?? (() => setMuted(id, !muted))}
          title={muteTitle}
          aria-pressed={muted}
        >
          <span>{muted ? "UNMUTE" : "LIVE"}</span>
        </button>
        <HorizontalFader value={fader} onChange={onFader} label={label} />
        {!isBuiltIn && (
          <button
            className="am-remove"
            onClick={() => remove(id)}
            disabled={locked}
            title={locked ? "Stop recording to remove inputs" : `Remove ${label}`}
            aria-label={`Remove ${label}`}
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
});

function AddSourceMenu({ locked, full, existing }: { locked: boolean; full: boolean; existing: Set<string> }) {
  const add = useAudioMixer((s) => s.add);
  const [open, setOpen] = useState(false);
  const [devices, setDevices] = useState<AudioDevice[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    listAudioDevices()
      .then((d) => alive && setDevices(Array.isArray(d) ? d : []))
      .catch(() => alive && setDevices([]));
    return () => {
      alive = false;
    };
  }, [open]);

  const available = (devices ?? []).filter((d) => d.is_input && d.uid && !existing.has(d.uid));
  const disabled = locked || full;
  const title = locked
    ? "Stop recording to add inputs"
    : full
    ? `Up to ${MAX_EXTRA_INPUTS} extra inputs`
    : "Add another microphone to the mix";

  return (
    <div className="am-add">
      <button
        className="am-add-btn"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        title={title}
        aria-expanded={open}
      >
        + Add audio source
      </button>
      {open && !disabled && (
        <div className="am-add-menu" role="menu">
          {devices === null ? (
            <div className="am-add-empty">Scanning inputs…</div>
          ) : available.length === 0 ? (
            <div className="am-add-empty">No other input devices found</div>
          ) : (
            available.map((d) => (
              <button
                key={d.uid!}
                role="menuitem"
                className="am-add-item"
                onClick={() => {
                  setOpen(false);
                  void add("mic", d.uid, d.name);
                }}
              >
                {d.name}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

interface AudioMixerProps {
  /** Overrides the mic strip's mute handler (the studio routes it through its toast). */
  onToggleMicMute?: () => void;
}

/**
 * Store-driven mixer: one strip per native audio input (vertical fader,
 * segmented meter, mute) plus "+ Add audio source". All state lives in useAudioMixer.
 */
function AudioMixer({ onToggleMicMute }: AudioMixerProps) {
  useAudioPolling();
  const { inputs, error } = useAudioMixer(useShallow((s) => ({ inputs: s.inputs, error: s.error })));
  const locked = useRecording((s) => s.state === "recording" || s.state === "paused");

  const extras = inputs.filter((i) => i.kind !== "mic" && i.kind !== "system");
  const existing = new Set(inputs.map((i) => i.device_uid).filter((u): u is string => !!u));

  return (
    <div className="am-root">
      <div className="am-strips">
        {inputs.map((input) => (
          <ChannelStrip
            key={input.id}
            input={input}
            locked={locked}
            onToggleMute={input.id === "mic" ? onToggleMicMute : undefined}
          />
        ))}
      </div>
      <AddSourceMenu locked={locked} full={extras.length >= MAX_EXTRA_INPUTS} existing={existing} />
      {error && <div className="am-error">{error}</div>}
    </div>
  );
}

export default memo(AudioMixer);
