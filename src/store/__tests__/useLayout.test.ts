import { describe, it, expect, beforeEach } from "vitest";
import { useLayout } from "../useLayout";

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
});
