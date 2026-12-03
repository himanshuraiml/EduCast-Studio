import { useEffect } from "react";
import { create } from "zustand";
import {
  listAudioInputs,
  addAudioInput,
  removeAudioInput,
  setAudioInputVolume,
  setAudioInputMuted,
  getAudioLevels,
} from "../services/nativeDevices";
import type { AudioInputInfo } from "../types";

/**
 * Native audio mixer state. Every consumer (Audio Console, pre-flight meters,
 * speaking-while-muted detector) reads levels from here: get_audio_levels
 * resets each input's peak on read, so exactly ONE poller may exist. It runs
 * at ~15Hz while at least one consumer is mounted.
 *
 * Volume is the linear multiplier the backend applies (0..1); the UI fader
 * position p maps to volume p^3 (see faderToVolume / volumeToFader).
 */
export interface AudioLevelReading {
  level: number;
  db: number;
}

interface AudioMixerState {
  inputs: AudioInputInfo[];
  levels: Record<string, AudioLevelReading>;
  /** false when the last level read failed and levels are simulated. */
  levelsOk: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  add: (kind: "mic" | "app", deviceUid?: string | null, label?: string) => Promise<AudioInputInfo | null>;
  remove: (id: string) => Promise<void>;
  setVolume: (id: string, volume: number) => void;
  setMuted: (id: string, muted: boolean) => Promise<void>;
}

export const faderToVolume = (p: number) => Math.pow(Math.max(0, Math.min(1, p)), 3);
export const volumeToFader = (v: number) => Math.cbrt(Math.max(0, Math.min(1, v)));
export const volumeToDb = (v: number) => (v <= 0.0001 ? -Infinity : 20 * Math.log10(v));

const DEFAULT_INPUTS: AudioInputInfo[] = [
  { id: "mic", kind: "mic", label: "Teacher Mic", device_uid: null, volume: 1, muted: false, track: 1 },
  { id: "system", kind: "system", label: "System Audio", device_uid: null, volume: 1, muted: false, track: 2 },
];

let consumers = 0;
const NOT_READY_RE = /not initiali[sz]ed/i;
const RETRY_MIN_MS = 500;
const RETRY_MAX_MS = 2000;
let retryDelay = RETRY_MIN_MS;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleRetry() {
  if (retryTimer !== null || consumers <= 0) return;
  const delay = retryDelay;
  retryDelay = Math.min(RETRY_MAX_MS, retryDelay * 2);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (consumers > 0) void useAudioMixer.getState().refresh();
  }, delay);
}

function clearRetry() {
  if (retryTimer !== null) clearTimeout(retryTimer);
  retryTimer = null;
  retryDelay = RETRY_MIN_MS;
}

const errText = (e: unknown) => (typeof e === "string" ? e : (e as Error)?.message ?? "Audio mixer error");

// Per-input volume writes are coalesced: at most one IPC in flight, latest wins.
const volumeInFlight = new Map<string, boolean>();
const volumePending = new Map<string, number>();

function flushVolume(id: string) {
  if (volumeInFlight.get(id)) return;
  const v = volumePending.get(id);
  if (v === undefined) return;
  volumePending.delete(id);
  volumeInFlight.set(id, true);
  setAudioInputVolume(id, v)
    .catch((e) => useAudioMixer.setState({ error: errText(e) }))
    .finally(() => {
      volumeInFlight.set(id, false);
      flushVolume(id);
    });
}

export const useAudioMixer = create<AudioMixerState>((set, get) => ({
  inputs: DEFAULT_INPUTS,
  levels: {},
  levelsOk: false,
  error: null,

  refresh: async () => {
    try {
      const inputs = await listAudioInputs();
      retryDelay = RETRY_MIN_MS;
      if (Array.isArray(inputs) && inputs.length > 0) set({ inputs, error: null });
      else set({ error: null });
    } catch (e) {
      const msg = errText(e);
      if (NOT_READY_RE.test(msg)) {
        // Engine not initialised yet: not an error, retry with backoff.
        scheduleRetry();
      } else {
        set({ error: msg });
      }
    }
  },

  add: async (kind, deviceUid, label) => {
    try {
      const info = await addAudioInput(kind, deviceUid, label);
      await get().refresh();
      return info;
    } catch (e) {
      set({ error: errText(e) });
      return null;
    }
  },

  remove: async (id) => {
    try {
      await removeAudioInput(id);
      set((s) => ({ inputs: s.inputs.filter((i) => i.id !== id), error: null }));
    } catch (e) {
      set({ error: errText(e) });
    }
  },

  setVolume: (id, volume) => {
    const v = Math.max(0, Math.min(1, volume));
    set((s) => ({ inputs: s.inputs.map((i) => (i.id === id ? { ...i, volume: v } : i)) }));
    volumePending.set(id, v);
    flushVolume(id);
  },

  setMuted: async (id, muted) => {
    const prev = get().inputs.find((i) => i.id === id)?.muted ?? false;
    set((s) => ({ inputs: s.inputs.map((i) => (i.id === id ? { ...i, muted } : i)) }));
    try {
      await setAudioInputMuted(id, muted);
    } catch (e) {
      set((s) => ({
        inputs: s.inputs.map((i) => (i.id === id ? { ...i, muted: prev } : i)),
        error: errText(e),
      }));
    }
  },
}));

// ── Shared poller ───────────────────────────────────────────────────────────

const POLL_MS = 66; // ~15Hz
let timer: ReturnType<typeof setInterval> | null = null;
let busy = false;

async function poll() {
  if (busy) return;
  busy = true;
  try {
    const readings = await getAudioLevels();
    const levels: Record<string, AudioLevelReading> = {};
    for (const r of readings ?? []) levels[r.id] = { level: r.level, db: r.db };
    useAudioMixer.setState({ levels, levelsOk: true });
  } catch {
    // Backend unreachable / engine not ready: no levels (never fabricate them).
    useAudioMixer.setState({ levels: {}, levelsOk: false });
  } finally {
    busy = false;
  }
}

export function startAudioPolling() {
  consumers += 1;
  if (consumers === 1 && timer === null) {
    void useAudioMixer.getState().refresh();
    timer = setInterval(poll, POLL_MS);
  }
}

export function stopAudioPolling() {
  consumers = Math.max(0, consumers - 1);
  if (consumers === 0 && timer !== null) {
    clearInterval(timer);
    timer = null;
    clearRetry();
  }
}

/** Keeps the shared poller alive while the calling component is mounted. */
export function useAudioPolling(enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    startAudioPolling();
    return stopAudioPolling;
  }, [enabled]);
}

/** Test helper. */
export function __resetAudioPollingForTests() {
  consumers = 0;
  if (timer !== null) clearInterval(timer);
  timer = null;
  busy = false;
  clearRetry();
}
