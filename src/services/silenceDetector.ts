import type { DetectedSilence } from "../types";
import { isTauri } from "./ipc";
import { analyzeAudio } from "./nativeDevices";

export interface SilenceDetectorOptions {
  /** Decibel threshold below which audio is considered silence (e.g. -38 dB). Default: -38 */
  thresholdDb?: number;
  /** Minimum duration of silence to detect in milliseconds. Default: 800 */
  minDurationMs?: number;
  /** Padding in ms kept before and after speech to avoid clipped words. Default: 100 */
  paddingMs?: number;
  /** Analysis window size in ms. Default: 50 */
  windowMs?: number;
}

/**
 * Computes RMS (Root Mean Square) energy of an audio channel slice.
 */
export function computeRms(channelData: Float32Array, startSample: number, endSample: number): number {
  let sum = 0;
  const count = endSample - startSample;
  if (count <= 0) return 0;

  for (let i = startSample; i < endSample; i++) {
    const val = channelData[i];
    sum += val * val;
  }
  return Math.sqrt(sum / count);
}

/**
 * Converts linear RMS value to Decibels (dBFS).
 */
export function rmsToDb(rms: number): number {
  if (rms <= 1e-5) return -100;
  return 20 * Math.log10(rms);
}

export interface WindowTiming {
  /** Exact duration of one analysis window in ms. */
  windowMs: number;
  /** Total duration of the analysed audio in ms. */
  totalMs: number;
}

const timingByDb = new WeakMap<Float32Array, WindowTiming>();

/**
 * Computes per-window loudness (max channel RMS, in dBFS) for an AudioBuffer.
 * This is the expensive pass; the result can be cached and re-thresholded
 * cheaply with findSilences().
 */
export function computeWindowDb(audioBuffer: AudioBuffer, windowMs = 50): Float32Array {
  const sampleRate = audioBuffer.sampleRate;
  const numChannels = audioBuffer.numberOfChannels;
  const totalSamples = audioBuffer.length;
  const windowSamples = Math.max(1, Math.floor((windowMs / 1000) * sampleRate));

  if (totalSamples === 0 || numChannels === 0) {
    return new Float32Array(0);
  }

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }

  const numWindows = Math.ceil(totalSamples / windowSamples);
  const dbs = new Float32Array(numWindows);

  for (let w = 0; w < numWindows; w++) {
    const startSample = w * windowSamples;
    const endSample = Math.min(startSample + windowSamples, totalSamples);

    let maxChannelRms = 0;
    for (let c = 0; c < numChannels; c++) {
      const channelRms = computeRms(channels[c], startSample, endSample);
      if (channelRms > maxChannelRms) {
        maxChannelRms = channelRms;
      }
    }
    dbs[w] = rmsToDb(maxChannelRms);
  }

  timingByDb.set(dbs, {
    windowMs: (windowSamples / sampleRate) * 1000,
    totalMs: (totalSamples / sampleRate) * 1000,
  });
  return dbs;
}

/**
 * Finds silence ranges in a per-window dB array (see computeWindowDb).
 * Timing defaults to the one recorded by computeWindowDb for this array.
 */
export function findSilences(
  db: Float32Array,
  options: SilenceDetectorOptions = {},
  timing?: WindowTiming
): DetectedSilence[] {
  const { thresholdDb = -38, minDurationMs = 800, paddingMs = 100, windowMs = 50 } = options;
  const numWindows = db.length;
  if (numWindows === 0) return [];
  const t = timing ?? timingByDb.get(db) ?? { windowMs, totalMs: numWindows * windowMs };
  const winMs = t.windowMs;

  const silences: DetectedSilence[] = [];
  let inSilence = false;
  let silenceStartWindow = 0;

  for (let w = 0; w < numWindows; w++) {
    if (db[w] < thresholdDb) {
      if (!inSilence) {
        inSilence = true;
        silenceStartWindow = w;
      }
    } else if (inSilence) {
      inSilence = false;
      const startMs = silenceStartWindow * winMs;
      const endMs = w * winMs;
      const durationMs = endMs - startMs;

      if (durationMs >= minDurationMs) {
        // Apply padding so we don't cut right next to speech
        const paddedStart = Math.min(startMs + paddingMs, endMs);
        const paddedEnd = Math.max(endMs - paddingMs, paddedStart);
        const paddedDuration = paddedEnd - paddedStart;

        if (paddedDuration >= 200) {
          silences.push({
            id: crypto.randomUUID(),
            startMs: Math.round(paddedStart),
            endMs: Math.round(paddedEnd),
            durationMs: Math.round(paddedDuration),
          });
        }
      }
    }
  }

  // Handle trailing silence run at the end of recording
  if (inSilence) {
    const startMs = silenceStartWindow * winMs;
    const endMs = t.totalMs;
    const durationMs = endMs - startMs;

    if (durationMs >= minDurationMs) {
      const paddedStart = Math.min(startMs + paddingMs, endMs);
      const paddedEnd = endMs;
      const paddedDuration = paddedEnd - paddedStart;

      if (paddedDuration >= 200) {
        silences.push({
          id: crypto.randomUUID(),
          startMs: Math.round(paddedStart),
          endMs: Math.round(paddedEnd),
          durationMs: Math.round(paddedDuration),
        });
      }
    }
  }

  return silences;
}

/**
 * Analyzes an AudioBuffer and returns detected silence ranges.
 */
export function detectSilencesFromAudioBuffer(
  audioBuffer: AudioBuffer,
  options: SilenceDetectorOptions = {}
): DetectedSilence[] {
  const db = computeWindowDb(audioBuffer, options.windowMs ?? 50);
  return findSilences(db, options);
}

async function decodeToWindowDb(source: Blob | string, windowMs: number): Promise<Float32Array> {
  let arrayBuffer: ArrayBuffer;
  if (typeof source === "string") {
    const res = await fetch(source);
    arrayBuffer = await res.arrayBuffer();
  } else {
    arrayBuffer = await source.arrayBuffer();
  }
  const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) {
    throw new Error("AudioContext is not supported in this environment");
  }

  const audioCtx = new AudioContextClass();
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    return computeWindowDb(audioBuffer, windowMs);
  } finally {
    if (audioCtx.state !== "closed") {
      await audioCtx.close();
    }
  }
}

// Decoded loudness cache: re-thresholding (sensitivity change) must not re-decode.
const blobDbCache = new WeakMap<Blob, Map<number, Promise<Float32Array>>>();
const urlDbCache = new Map<string, Map<number, Promise<Float32Array>>>();
const URL_CACHE_MAX = 4;

/** dB array from the backend (analyze_audio) — avoids decoding audio in the WebView. */
async function backendWindowDb(path: string, windowMs: number): Promise<Float32Array> {
  const db = await analyzeAudio(path, windowMs);
  const arr = Float32Array.from(db);
  timingByDb.set(arr, { windowMs, totalMs: arr.length * windowMs });
  return arr;
}

async function resolveWindowDb(
  source: Blob | string,
  windowMs: number,
  nativePath?: string
): Promise<Float32Array> {
  if (nativePath && isTauri()) {
    try {
      return await backendWindowDb(nativePath, windowMs);
    } catch (err) {
      console.warn("[silenceDetector] analyze_audio failed, falling back to WebAudio decode:", err);
    }
  }
  return decodeToWindowDb(source, windowMs);
}

/**
 * Per-source cached per-window dB array (backend analysis when a native path
 * is given and we run in Tauri, WebAudio decode otherwise). Shared by silence
 * detection and the timeline waveform so a recording is analysed only once.
 */
export function getCachedWindowDb(
  source: Blob | string,
  windowMs = 50,
  nativePath?: string
): Promise<Float32Array> {
  let perSource: Map<number, Promise<Float32Array>> | undefined;
  if (typeof source === "string") {
    perSource = urlDbCache.get(source);
    if (!perSource) {
      perSource = new Map();
      urlDbCache.set(source, perSource);
      if (urlDbCache.size > URL_CACHE_MAX) {
        const oldest = urlDbCache.keys().next().value;
        if (oldest !== undefined) urlDbCache.delete(oldest);
      }
    }
  } else {
    perSource = blobDbCache.get(source);
    if (!perSource) {
      perSource = new Map();
      blobDbCache.set(source, perSource);
    }
  }
  let p = perSource.get(windowMs);
  if (!p) {
    p = resolveWindowDb(source, windowMs, nativePath);
    perSource.set(windowMs, p);
    // Don't cache failures.
    p.catch(() => perSource!.delete(windowMs));
  }
  return p;
}

/**
 * Detects silences from a Blob or a URL (e.g. convertFileSrc(path)). The
 * decoded dB array is cached per source so changing the sensitivity only
 * re-runs findSilences().
 */
export async function detectSilencesFromSource(
  source: Blob | string,
  options: SilenceDetectorOptions = {},
  nativePath?: string
): Promise<DetectedSilence[]> {
  try {
    const db = await getCachedWindowDb(source, options.windowMs ?? 50, nativePath);
    return findSilences(db, options);
  } catch (err) {
    console.error("Failed to detect audio silences:", err);
    return [];
  }
}

/**
 * Main helper to detect silences directly from a video or audio Blob.
 */
export async function detectSilencesFromBlob(
  blob: Blob,
  options: SilenceDetectorOptions = {}
): Promise<DetectedSilence[]> {
  return detectSilencesFromSource(blob, options);
}

/**
 * Converts a per-window dB array into normalized 0..1 peaks for the timeline
 * waveform: max-pooled into at most `buckets` bars, mapped linearly over
 * [floorDb, 0] dB.
 */
export function dbToWaveform(db: ArrayLike<number>, buckets = 400, floorDb = -60): number[] {
  const n = db.length;
  if (n === 0) return [];
  const count = Math.min(buckets, n);
  const out: number[] = new Array(count);
  for (let b = 0; b < count; b++) {
    const start = Math.floor((b * n) / count);
    const end = Math.max(start + 1, Math.floor(((b + 1) * n) / count));
    let max = -100;
    for (let i = start; i < end && i < n; i++) if (db[i] > max) max = db[i];
    out[b] = Math.min(1, Math.max(0, (max - floorDb) / -floorDb));
  }
  return out;
}
