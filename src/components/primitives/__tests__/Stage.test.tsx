import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import Stage from "../Stage";

describe("Stage", () => {
  it("reports its region on mount", () => {
    const onRegionChange = vi.fn();
    render(<Stage onRegionChange={onRegionChange} />);
    expect(onRegionChange).toHaveBeenCalledTimes(1);
    expect(onRegionChange).toHaveBeenCalledWith(
      expect.objectContaining({ x: expect.any(Number), y: expect.any(Number), w: expect.any(Number), h: expect.any(Number) })
    );
  });

  it("renders a single stage surface with no nested interactive content beyond the placeholder slot", () => {
    const { container } = render(<Stage onRegionChange={() => {}} placeholder={<span>waiting</span>} />);
    const surface = container.querySelector("[data-stage-surface]");
    expect(surface).not.toBeNull();
    expect(surface?.textContent).toBe("waiting");
  });
});
