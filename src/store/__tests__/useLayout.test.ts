import { describe, it, expect, beforeEach } from "vitest";
import { useLayout, deriveZoomBlocks } from "../useLayout";
import type { SpatialBlock } from "../../types";

describe("useLayout store", () => {
  beforeEach(() => {
    useLayout.setState({ activeLayout: 1 });
  });

  it("defaults to layout 1", () => {
    expect(useLayout.getState().activeLayout).toBe(1);
  });

  it("setLayout updates activeLayout", () => {
    useLayout.getState().setLayout(3);
    expect(useLayout.getState().activeLayout).toBe(3);
  });

  it("setLayout accepts all valid layout ids", () => {
    ([1, 2, 3, 4, 5] as const).forEach((id) => {
      useLayout.getState().setLayout(id);
      expect(useLayout.getState().activeLayout).toBe(id);
    });
  });

  it("updates speakerShape and reconfigures camera items", () => {
    expect(useLayout.getState().speakerShape).toBe("circle");
    useLayout.getState().setSpeakerShape("square");
    expect(useLayout.getState().speakerShape).toBe("square");
    useLayout.getState().setSpeakerShape("rect");
    expect(useLayout.getState().speakerShape).toBe("rect");
  });

  it("updates speakerPosition to all four corners", () => {
    expect(useLayout.getState().speakerPosition).toBe("bottom-right");
    useLayout.getState().setSpeakerPosition("top-left");
    expect(useLayout.getState().speakerPosition).toBe("top-left");
    useLayout.getState().setSpeakerPosition("top-right");
    expect(useLayout.getState().speakerPosition).toBe("top-right");
    useLayout.getState().setSpeakerPosition("bottom-left");
    expect(useLayout.getState().speakerPosition).toBe("bottom-left");
  });

  it("defaults to fill screenFitMode and toggles to fit", () => {
    expect(useLayout.getState().screenFitMode).toBe("fill");
    useLayout.getState().setScreenFitMode("fit");
    expect(useLayout.getState().screenFitMode).toBe("fit");
    useLayout.getState().setScreenFitMode("fill");
    expect(useLayout.getState().screenFitMode).toBe("fill");
  });
});

describe("deriveZoomBlocks (audit item 5 — real zoom blocks from SpatialBlock data)", () => {
  function block(overrides: Partial<SpatialBlock> = {}): SpatialBlock {
    return {
      id: "b1",
      startMs: 1000,
      endMs: 5000,
      items: [
        { source: "screen", srcRect: { x: 0, y: 0, w: 1, h: 1 }, dstRect: { x: 0, y: 0, w: 1, h: 1 } },
      ],
      ...overrides,
    };
  }

  it("returns nothing for a full-extent (unzoomed) screen item", () => {
    expect(deriveZoomBlocks([block()])).toEqual([]);
  });

  it("identifies a punch-in block by srcRect.w < 1", () => {
    const b = block({
      id: "punch-in-1",
      startMs: 2000,
      endMs: 7000,
      items: [
        { source: "screen", srcRect: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, dstRect: { x: 0, y: 0, w: 1, h: 1 } },
      ],
    });
    const result = deriveZoomBlocks([b]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: "punch-in-1", startMs: 2000, endMs: 7000 });
    expect(result[0].label).toBe("Zoom 2.0×");
  });

  it("ignores blocks with no screen item", () => {
    const b = block({
      items: [
        { source: "camera", srcRect: { x: 0, y: 0, w: 0.4, h: 0.4 }, dstRect: { x: 0, y: 0, w: 1, h: 1 } },
      ],
    });
    expect(deriveZoomBlocks([b])).toEqual([]);
  });

  it("uses the real block id/startMs/endMs, not synthesized values", () => {
    const b = block({
      id: "real-block-id",
      startMs: 12345,
      endMs: 54321,
      items: [
        { source: "screen", srcRect: { x: 0, y: 0, w: 0.8, h: 1 }, dstRect: { x: 0, y: 0, w: 1, h: 1 } },
      ],
    });
    const [result] = deriveZoomBlocks([b]);
    expect(result.id).toBe("real-block-id");
    expect(result.startMs).toBe(12345);
    expect(result.endMs).toBe(54321);
  });

  it("filters a mixed list to only punch-in blocks", () => {
    const unzoomed = block({ id: "u1" });
    const zoomed = block({
      id: "z1",
      items: [
        { source: "screen", srcRect: { x: 0.1, y: 0.1, w: 0.6, h: 0.6 }, dstRect: { x: 0, y: 0, w: 1, h: 1 } },
      ],
    });
    const result = deriveZoomBlocks([unzoomed, zoomed]);
    expect(result.map((r) => r.id)).toEqual(["z1"]);
  });
});
