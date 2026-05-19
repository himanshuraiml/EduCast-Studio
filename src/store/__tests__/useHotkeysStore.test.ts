import { describe, it, expect, beforeEach } from "vitest";
import { useHotkeysStore } from "../useHotkeysStore";

describe("useHotkeysStore", () => {
  beforeEach(() => {
    useHotkeysStore.getState().resetShortcuts();
  });

  it("has default shortcut values loaded at start", () => {
    const state = useHotkeysStore.getState();
    expect(state.shortcuts).toBeDefined();
    expect(state.shortcuts.length).toBeGreaterThan(5);

    const toggleRecord = state.shortcuts.find((s) => s.id === "toggle-record");
    expect(toggleRecord?.key).toBe(" ");
    expect(toggleRecord?.code).toBe("Space");
  });

  it("updates individual shortcut mapping keys successfully", () => {
    const store = useHotkeysStore.getState();
    const target = store.shortcuts[0];

    useHotkeysStore.getState().updateShortcut(target.id, {
      key: "r",
      ctrlKey: true,
      shiftKey: false,
    });

    const updated = useHotkeysStore.getState().shortcuts.find((s) => s.id === target.id);
    expect(updated?.key).toBe("r");
    expect(updated?.ctrlKey).toBe(true);
    expect(updated?.shiftKey).toBe(false);
  });

  it("resets all shortcuts back to factory defaults", () => {
    const store = useHotkeysStore.getState();
    const target = store.shortcuts[0];

    // Change value
    useHotkeysStore.getState().updateShortcut(target.id, {
      key: "x",
      ctrlKey: true,
    });

    // Reset
    useHotkeysStore.getState().resetShortcuts();

    const resetItem = useHotkeysStore.getState().shortcuts.find((s) => s.id === target.id);
    expect(resetItem?.key).toBe(target.key);
    expect(resetItem?.ctrlKey).toBeUndefined();
  });
});
