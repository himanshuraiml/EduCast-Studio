import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderLowerThirdBanner, renderFormulaBanner } from "../bannerRenderer";

describe("bannerRenderer", () => {
  beforeEach(() => {
    // Provide 2D canvas context mock for jsdom environment
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn().mockReturnValue({ width: 120 }),
      createLinearGradient: vi.fn().mockReturnValue({
        addColorStop: vi.fn(),
      }),
    };

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((type: string) => {
      if (type === "2d") return mockCtx as unknown as CanvasRenderingContext2D;
      return null;
    });

    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback: BlobCallback) => {
      callback(new Blob(["mock-png-data"], { type: "image/png" }));
    });

    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    );
  });

  it("renders a lower third banner and returns a valid path or url", async () => {
    const result = await renderLowerThirdBanner("Topic 1", "Introduction to Calculus", "Limits and Derivatives");
    expect(result).toBeDefined();
    expect(typeof result).toBe("string");
  });

  it("renders a formula banner and returns a valid path or url", async () => {
    const result = await renderFormulaBanner("Key Formula", "E = mc^2");
    expect(result).toBeDefined();
    expect(typeof result).toBe("string");
  });
});
