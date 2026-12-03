import { describe, it, expect } from "vitest";
import { buildSCORMPackage } from "../scorm";
import type { SCORMOptions } from "../scorm";

const baseOpts: SCORMOptions = {
  title: "My Lecture",
  version: "1.2",
  videoFilename: "lecture.mp4",
  chapters: [{ id: "1", timestamp: 0, label: "Intro" }],
  captions: [],
};

describe("buildSCORMPackage", () => {
  it("returns a Map with the required files", () => {
    const pkg = buildSCORMPackage(baseOpts);
    expect(pkg.has("imsmanifest.xml")).toBe(true);
    expect(pkg.has("index.html")).toBe(true);
    expect(pkg.has("scorm-api.js")).toBe(true);
  });

  describe("SCORM 1.2 manifest", () => {
    it("declares schemaversion 1.2", () => {
      const manifest = buildSCORMPackage({ ...baseOpts, version: "1.2" }).get("imsmanifest.xml")!;
      expect(manifest).toContain("<schemaversion>1.2</schemaversion>");
    });

    it("includes the video filename as a resource file", () => {
      const manifest = buildSCORMPackage(baseOpts).get("imsmanifest.xml")!;
      expect(manifest).toContain("lecture.mp4");
    });

    it("escapes XML special characters in the title", () => {
      const manifest = buildSCORMPackage({ ...baseOpts, title: "Lecture & Demo <1>" }).get("imsmanifest.xml")!;
      expect(manifest).toContain("Lecture &amp; Demo &lt;1&gt;");
    });
  });

  describe("SCORM 2004 manifest", () => {
    it("declares schemaversion 2004 4th Edition", () => {
      const manifest = buildSCORMPackage({ ...baseOpts, version: "2004" }).get("imsmanifest.xml")!;
      expect(manifest).toContain("2004 4th Edition");
    });

    it("uses completion_status not lesson_status", () => {
      const html = buildSCORMPackage({ ...baseOpts, version: "2004" }).get("index.html")!;
      expect(html).toContain("cmi.completion_status");
      expect(html).not.toContain("cmi.core.lesson_status");
    });
  });

  describe("SCO player HTML", () => {
    it("embeds the video filename as source", () => {
      const html = buildSCORMPackage(baseOpts).get("index.html")!;
      expect(html).toContain("lecture.mp4");
    });

    it("references captions.vtt track", () => {
      const html = buildSCORMPackage(baseOpts).get("index.html")!;
      expect(html).toContain("captions.vtt");
    });

    it("includes SCORM API initialization call", () => {
      const html = buildSCORMPackage(baseOpts).get("index.html")!;
      expect(html).toContain("api.Initialize");
    });

    it("embeds quiz checkpoints JSON into the player script", () => {
      const html = buildSCORMPackage({
        ...baseOpts,
        quizCheckpoints: [
          {
            id: "q1",
            timestampMs: 5000,
            title: "Question 1",
            question: "What is 2+2?",
            type: "multiple-choice",
            options: [
              { id: "o1", text: "4", isCorrect: true },
              { id: "o2", text: "5", isCorrect: false },
            ],
            requireCorrect: true,
            allowRetry: true,
          },
        ],
      }).get("index.html")!;
      expect(html).toContain("What is 2+2?");
      expect(html).toContain("Question 1");
      expect(html).toContain("quizOverlay");
    });
  });

  describe("SCORM API stub", () => {
    it("exports both API_1484_11 and API globals", () => {
      const stub = buildSCORMPackage(baseOpts).get("scorm-api.js")!;
      expect(stub).toContain("window.API_1484_11 = api");
      expect(stub).toContain("window.API = api");
    });
  });
});
