import { describe, it, expect, beforeEach } from "vitest";
import { useCaptions, parseScriptSlideSections } from "../useCaptions";

describe("useCaptions store", () => {
  beforeEach(() => {
    useCaptions.setState({
      lines: [],
      captionsEnabled: false,
      scriptText: "",
      teleprompter: {
        speed: 3,
        opacity: 0.85,
        fontSize: 24,
        mirrored: false,
        visible: false,
        fontFamily: "sans",
        lineSpacing: "normal",
        alignment: "center",
        centerFocusHighlight: true,
        readingMarginGuide: false,
        readingCueColor: "#6366f1",
        autoPause: false,
        sensitivity: 7,
        pauseThreshold: 1.2,
      },
    });
  });

  it("addLine appends caption lines", () => {
    useCaptions.getState().addLine({ id: "1", text: "Hello", startMs: 0, isFinal: true });
    expect(useCaptions.getState().lines).toHaveLength(1);
  });

  it("updateLine mutates the correct line", () => {
    useCaptions.getState().addLine({ id: "1", text: "Hello", startMs: 0, isFinal: false });
    useCaptions.getState().updateLine("1", { text: "Hello world" });
    expect(useCaptions.getState().lines[0].text).toBe("Hello world");
  });

  it("clearLines empties the lines array", () => {
    useCaptions.getState().addLine({ id: "1", text: "X", startMs: 0, isFinal: true });
    useCaptions.getState().clearLines();
    expect(useCaptions.getState().lines).toHaveLength(0);
  });

  it("caps lines buffer at 200 entries", () => {
    const { addLine } = useCaptions.getState();
    for (let i = 0; i < 210; i++) {
      addLine({ id: `${i}`, text: `Line ${i}`, startMs: i * 1000, isFinal: true });
    }
    expect(useCaptions.getState().lines.length).toBeLessThanOrEqual(200);
  });

  it("setTeleprompter merges partial updates", () => {
    useCaptions.getState().setTeleprompter({ speed: 7, mirrored: true });
    const tp = useCaptions.getState().teleprompter;
    expect(tp.speed).toBe(7);
    expect(tp.mirrored).toBe(true);
    expect(tp.fontSize).toBe(24); // unchanged
  });

  it("setCaptionsEnabled toggles the flag", () => {
    useCaptions.getState().setCaptionsEnabled(true);
    expect(useCaptions.getState().captionsEnabled).toBe(true);
    useCaptions.getState().setCaptionsEnabled(false);
    expect(useCaptions.getState().captionsEnabled).toBe(false);
  });

  it("jumpToSlide updates targetSlideIndex and increments jumpSignal", () => {
    expect(useCaptions.getState().targetSlideIndex).toBe(null);
    expect(useCaptions.getState().jumpSignal).toBe(0);

    useCaptions.getState().jumpToSlide(3);
    expect(useCaptions.getState().targetSlideIndex).toBe(3);
    expect(useCaptions.getState().jumpSignal).toBe(1);

    useCaptions.getState().jumpToSlide(3);
    expect(useCaptions.getState().jumpSignal).toBe(2);
  });
});

describe("parseScriptSlideSections", () => {
  it("returns empty array for empty script", () => {
    expect(parseScriptSlideSections("")).toEqual([]);
  });

  it("returns single fallback section if no slide tags are present", () => {
    const script = "Welcome everyone to our presentation today.";
    const sections = parseScriptSlideSections(script);
    expect(sections).toHaveLength(1);
    expect(sections[0].slideIndex).toBe(1);
    expect(sections[0].content).toBe(script);
  });

  it("parses multiple slide tags with titles and plain tags", () => {
    const script = `[Slide 1: Introduction]
Welcome everyone to the session.

[Slide 2]
Here are our core system requirements.

[Slide 3: Deep Dive]
Let us examine the architecture in detail.`;

    const sections = parseScriptSlideSections(script);
    expect(sections).toHaveLength(3);

    expect(sections[0].slideIndex).toBe(1);
    expect(sections[0].title).toBe("Introduction");
    expect(sections[0].content).toContain("Welcome everyone to the session.");

    expect(sections[1].slideIndex).toBe(2);
    expect(sections[1].title).toBeUndefined();
    expect(sections[1].content).toContain("Here are our core system requirements.");

    expect(sections[2].slideIndex).toBe(3);
    expect(sections[2].title).toBe("Deep Dive");
    expect(sections[2].content).toContain("Let us examine the architecture in detail.");
  });
});


