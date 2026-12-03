import { describe, it, expect } from "vitest";
import { LAYOUTS, getLayout } from "../layouts";

describe("LAYOUTS", () => {
  it("defines exactly 6 layouts", () => {
    expect(LAYOUTS).toHaveLength(6);
  });

  it("has sequential ids 1 through 6", () => {
    expect(LAYOUTS.map((l) => l.id)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("every layout has a non-empty name, icon, and description", () => {
    LAYOUTS.forEach((l) => {
      expect(l.name.length).toBeGreaterThan(0);
      expect(l.icon.length).toBeGreaterThan(0);
      expect(l.description.length).toBeGreaterThan(0);
    });
  });

  it("configures layout 4 as Slides Only (fullscreen slides, speaker hidden)", () => {
    const layout4 = getLayout(4);
    expect(layout4.name).toBe("Slides Only");
    expect(layout4.description).toContain("speaker hidden");
  });
});

describe("getLayout", () => {
  it("returns the correct layout for each id", () => {
    LAYOUTS.forEach((l) => {
      expect(getLayout(l.id).id).toBe(l.id);
    });
  });

  it("falls back to layout 1 for an unknown id", () => {
    // @ts-expect-error testing invalid input
    expect(getLayout(99).id).toBe(1);
  });
});
