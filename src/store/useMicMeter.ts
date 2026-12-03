import { useEffect, type RefObject } from "react";
import { create } from "zustand";
import { useAudioMixer, useAudioPolling } from "./useAudioMixer";

/**
 * Mic-level facade over the shared audio-mixer poller. It never calls
 * get_mic_level (that read resets the peak and would steal it from
 * get_audio_levels); it just mirrors levels.mic from useAudioMixer.
 */
interface MicMeterState {
  level: number;
  db: number;
  /** false when the last IPC read failed (browser preview) and level/db are simulated. */
  ok: boolean;
}

export const useMicMeter = create<MicMeterState>(() => ({ level: 0, db: -60, ok: false }));

useAudioMixer.subscribe((s, prev) => {
  if (s.levels === prev.levels) return;
  const mic = s.levels.mic;
  if (mic) useMicMeter.setState({ level: mic.level, db: mic.db, ok: s.levelsOk });
});

/** Keeps the shared poller alive while the calling component is mounted. */
export function useMicMeterPolling(enabled = true): void {
  useAudioPolling(enabled);
}

/**
 * Mounts the poller and writes the level straight to `ref`'s width (no React
 * re-render). `hidden` forces 0 (e.g. muted).
 */
export function useMicMeterBar(ref: RefObject<HTMLElement | null>, hidden = false): void {
  useMicMeterPolling();
  useEffect(() => {
    const apply = (level: number) => {
      const el = ref.current;
      if (!el) return;
      const pct = hidden ? 0 : Math.min(100, Math.max(0, level * 100));
      el.style.width = `${pct}%`;
    };
    apply(useMicMeter.getState().level);
    return useMicMeter.subscribe((s) => apply(s.level));
  }, [ref, hidden]);
}
