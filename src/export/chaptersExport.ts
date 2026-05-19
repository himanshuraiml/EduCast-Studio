import type { ChapterMarker, CaptionLine } from "../types";

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return `${String(h).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function formatVttTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const msRem = ms % 1000;
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return `${String(h).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}.${String(msRem).padStart(3, "0")}`;
}

/** YouTube description chapters format: HH:MM:SS Label */
export function toYouTubeChapters(chapters: ChapterMarker[]): string {
  return chapters
    .map((ch) => `${formatMs(ch.timestamp)} ${ch.label}`)
    .join("\n");
}

/** WebVTT subtitle format */
export function toWebVTT(captions: CaptionLine[]): string {
  const lines = ["WEBVTT", ""];
  captions
    .filter((c) => c.isFinal)
    .forEach((c, i) => {
      const start = formatVttTime(c.startMs);
      const end = formatVttTime(c.endMs ?? c.startMs + 3000);
      lines.push(`${i + 1}`);
      lines.push(`${start} --> ${end}`);
      lines.push(c.text);
      lines.push("");
    });
  return lines.join("\n");
}

/** Coursera metadata JSON format */
export function toCourseraJSON(chapters: ChapterMarker[], captions: CaptionLine[]): string {
  const payload = {
    version: "1.0",
    chapters: chapters.map((ch, i) => ({
      index: i + 1,
      title: ch.label,
      startTimeMs: ch.timestamp,
    })),
    subtitles: captions
      .filter((c) => c.isFinal)
      .map((c) => ({
        startTimeMs: c.startMs,
        endTimeMs: c.endMs ?? c.startMs + 3000,
        text: c.text,
      })),
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadText(filename: string, content: string, mimeType = "text/plain"): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
