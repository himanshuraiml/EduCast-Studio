import { describe, it, expect, beforeEach } from "vitest";
import { useRecording } from "../useRecording";

function getStore() {
  return useRecording.getState();
}

describe("useRecording store", () => {
  beforeEach(() => {
    useRecording.setState({
      state: "idle",
      elapsedMs: 0,
      sessionId: null,
      chapters: [],
      activeLayout: 1,
    });
  });

  it("initial state is idle", () => {
    expect(getStore().state).toBe("idle");
  });

  it("setState transitions to recording", () => {
    getStore().setState("recording");
    expect(getStore().state).toBe("recording");
  });

  it("setState transitions to paused", () => {
    getStore().setState("paused");
    expect(getStore().state).toBe("paused");
  });

  it("addChapter inserts and sorts by timestamp", () => {
    const { addChapter } = getStore();
    addChapter({ id: "b", timestamp: 5000, label: "B" });
    addChapter({ id: "a", timestamp: 1000, label: "A" });
    addChapter({ id: "c", timestamp: 10000, label: "C" });
    const { chapters } = getStore();
    expect(chapters.map((c) => c.id)).toEqual(["a", "b", "c"]);
  });

  it("removeChapter deletes the correct chapter", () => {
    const { addChapter, removeChapter } = getStore();
    addChapter({ id: "x", timestamp: 1000, label: "X" });
    addChapter({ id: "y", timestamp: 2000, label: "Y" });
    removeChapter("x");
    const { chapters } = getStore();
    expect(chapters).toHaveLength(1);
    expect(chapters[0].id).toBe("y");
  });

  it("renameChapter updates label without reordering", () => {
    const { addChapter, renameChapter } = getStore();
    addChapter({ id: "r", timestamp: 3000, label: "Old" });
    renameChapter("r", "New");
    const { chapters } = getStore();
    expect(chapters[0].label).toBe("New");
    expect(chapters[0].timestamp).toBe(3000);
  });

  it("resetSession clears state", () => {
    const store = getStore();
    store.setState("recording");
    store.addChapter({ id: "z", timestamp: 100, label: "Z" });
    store.setElapsed(9999);
    store.setSessionId("session-abc");
    store.resetSession();
    const s = getStore();
    expect(s.state).toBe("idle");
    expect(s.chapters).toHaveLength(0);
    expect(s.elapsedMs).toBe(0);
    expect(s.sessionId).toBeNull();
  });
});
