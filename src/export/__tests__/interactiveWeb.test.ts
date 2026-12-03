import { describe, it, expect } from "vitest";
import { buildInteractiveWebHTML, buildInteractiveWebPackage } from "../interactiveWeb";
import type { InteractiveWebOptions } from "../interactiveWeb";

const baseOpts: InteractiveWebOptions = {
  title: "Biology 101 Lecture",
  videoFilename: "lecture.mp4",
  chapters: [
    { id: "c1", timestamp: 0, label: "Introduction" },
    { id: "c2", timestamp: 120000, label: "Cell Structure" },
  ],
  captions: [
    { id: "cap1", text: "Welcome to Biology 101", startMs: 0, endMs: 3000, isFinal: true },
  ],
  quizCheckpoints: [
    {
      id: "q1",
      timestampMs: 60000,
      title: "Cell Organelle Check",
      question: "Which organelle generates ATP?",
      type: "multiple-choice",
      options: [
        { id: "o1", text: "Mitochondria", isCorrect: true },
        { id: "o2", text: "Ribosome", isCorrect: false },
      ],
      explanation: "Mitochondria is known as the powerhouse of the cell.",
      requireCorrect: true,
      allowRetry: true,
    },
  ],
};

describe("interactiveWeb export", () => {
  it("generates required package files", () => {
    const pkg = buildInteractiveWebPackage(baseOpts);
    expect(pkg.has("index.html")).toBe(true);
    expect(pkg.has("captions.vtt")).toBe(true);
  });

  it("builds player HTML with chapters and quiz overlay elements", () => {
    const html = buildInteractiveWebHTML(baseOpts);
    expect(html).toContain("Biology 101 Lecture");
    expect(html).toContain("lecture.mp4");
    expect(html).toContain("Cell Organelle Check");
    expect(html).toContain("Which organelle generates ATP?");
    expect(html).toContain("Mitochondria");
    expect(html).toContain("powerhouse of the cell");
    expect(html).toContain("quizOverlay");
  });

  it("generates correct WebVTT subtitle track", () => {
    const pkg = buildInteractiveWebPackage(baseOpts);
    const vtt = pkg.get("captions.vtt")!;
    expect(vtt).toContain("WEBVTT");
    expect(vtt).toContain("Welcome to Biology 101");
  });
});
