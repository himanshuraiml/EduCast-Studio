import { describe, it, expect } from "vitest";
import { toYouTubeChapters, toWebVTT, toCourseraJSON } from "../chaptersExport";
import type { ChapterMarker, CaptionLine } from "../../types";

const chapters: ChapterMarker[] = [
  { id: "1", timestamp: 0, label: "Introduction" },
  { id: "2", timestamp: 65_000, label: "Main Content" },
  { id: "3", timestamp: 3_661_000, label: "Conclusion" },
];

const captions: CaptionLine[] = [
  { id: "c1", text: "Hello world", startMs: 0, endMs: 2500, isFinal: true },
  { id: "c2", text: "Welcome to the lecture", startMs: 3000, endMs: 6000, isFinal: true },
  { id: "c3", text: "This is partial", startMs: 7000, isFinal: false },
];

describe("toYouTubeChapters", () => {
  it("formats timestamps as HH:MM:SS", () => {
    const result = toYouTubeChapters(chapters);
    expect(result).toContain("00:00:00 Introduction");
    expect(result).toContain("00:01:05 Main Content");
    expect(result).toContain("01:01:01 Conclusion");
  });

  it("returns empty string for no chapters", () => {
    expect(toYouTubeChapters([])).toBe("");
  });

  it("produces one line per chapter", () => {
    expect(toYouTubeChapters(chapters).split("\n")).toHaveLength(3);
  });
});

describe("toWebVTT", () => {
  it("starts with WEBVTT header", () => {
    expect(toWebVTT(captions)).toMatch(/^WEBVTT/);
  });

  it("only includes final captions", () => {
    const vtt = toWebVTT(captions);
    expect(vtt).toContain("Hello world");
    expect(vtt).toContain("Welcome to the lecture");
    expect(vtt).not.toContain("This is partial");
  });

  it("formats timestamps as HH:MM:SS.mmm", () => {
    const vtt = toWebVTT(captions);
    expect(vtt).toMatch(/\d{2}:\d{2}:\d{2}\.\d{3} --> \d{2}:\d{2}:\d{2}\.\d{3}/);
  });

  it("numbers cues sequentially", () => {
    const vtt = toWebVTT(captions);
    expect(vtt).toContain("\n1\n");
    expect(vtt).toContain("\n2\n");
  });
});

describe("toCourseraJSON", () => {
  it("produces valid JSON", () => {
    const json = toCourseraJSON(chapters, captions);
    expect(() => JSON.parse(json)).not.toThrow();
  });

  it("includes version field", () => {
    const parsed = JSON.parse(toCourseraJSON(chapters, captions));
    expect(parsed.version).toBe("1.0");
  });

  it("maps chapter timestamps correctly", () => {
    const parsed = JSON.parse(toCourseraJSON(chapters, captions));
    expect(parsed.chapters[0].startTimeMs).toBe(0);
    expect(parsed.chapters[1].startTimeMs).toBe(65_000);
    expect(parsed.chapters[2].startTimeMs).toBe(3_661_000);
  });

  it("only includes final captions in subtitles", () => {
    const parsed = JSON.parse(toCourseraJSON(chapters, captions));
    expect(parsed.subtitles).toHaveLength(2);
    expect(parsed.subtitles.every((s: { text: string }) => !s.text.includes("partial"))).toBe(true);
  });

  it("assigns sequential chapter indices starting at 1", () => {
    const parsed = JSON.parse(toCourseraJSON(chapters, captions));
    expect(parsed.chapters[0].index).toBe(1);
    expect(parsed.chapters[2].index).toBe(3);
  });
});
