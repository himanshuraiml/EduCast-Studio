import { describe, it, expect } from "vitest";
import {
  computeRms,
  rmsToDb,
  detectSilencesFromAudioBuffer,
} from "../silenceDetector";

describe("silenceDetector", () => {
  it("computes RMS correctly for flat signals", () => {
    const data = new Float32Array([0.5, 0.5, 0.5, 0.5]);
    const rms = computeRms(data, 0, 4);
    expect(rms).toBeCloseTo(0.5, 4);
  });

  it("converts RMS to dB accurately", () => {
    expect(rmsToDb(1.0)).toBeCloseTo(0, 2);
    expect(rmsToDb(0.1)).toBeCloseTo(-20, 2);
    expect(rmsToDb(0.01)).toBeCloseTo(-40, 2);
    expect(rmsToDb(0)).toBe(-100);
  });

  it("detects silent gaps from mock AudioBuffer", () => {
    const sampleRate = 1000; // 1000 samples per second
    const totalDurationSec = 5;
    const totalSamples = sampleRate * totalDurationSec;
    const channelData = new Float32Array(totalSamples);

    // 0s - 1s: Speech (amplitude 0.5)
    for (let i = 0; i < 1000; i++) channelData[i] = 0.5;

    // 1s - 3.5s: Silence (amplitude 0.0001, -80dB)
    for (let i = 1000; i < 3500; i++) channelData[i] = 0.0001;

    // 3.5s - 5s: Speech (amplitude 0.5)
    for (let i = 3500; i < 5000; i++) channelData[i] = 0.5;

    const mockAudioBuffer = {
      sampleRate,
      numberOfChannels: 1,
      length: totalSamples,
      duration: totalDurationSec,
      getChannelData: () => channelData,
    } as unknown as AudioBuffer;

    const silences = detectSilencesFromAudioBuffer(mockAudioBuffer, {
      thresholdDb: -38,
      minDurationMs: 800,
      paddingMs: 100,
      windowMs: 50,
    });

    expect(silences.length).toBe(1);
    expect(silences[0].startMs).toBeGreaterThanOrEqual(1000);
    expect(silences[0].endMs).toBeLessThanOrEqual(3500);
    expect(silences[0].durationMs).toBeGreaterThanOrEqual(1500);
  });
});
