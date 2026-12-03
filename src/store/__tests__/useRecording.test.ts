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
      recordingBlob: null,
      recordingDuration: 0,
      activeSegments: [],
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

  it("setChapters sets and sorts chapters", () => {
    getStore().setChapters([
      { id: "c2", timestamp: 15000, label: "Part 2" },
      { id: "c1", timestamp: 0, label: "Part 1" },
    ]);
    const { chapters } = getStore();
    expect(chapters).toHaveLength(2);
    expect(chapters[0].id).toBe("c1");
    expect(chapters[1].id).toBe("c2");
  });

  it("syncChaptersFromSlides creates chapters from slide markers", () => {
    getStore().syncChaptersFromSlides([
      { id: "s1", slideIndex: 1, timestamp: 0, endMs: 15000, title: "Intro" },
      { id: "s2", slideIndex: 2, timestamp: 15000, endMs: 30000, title: "Architecture" },
    ]);
    const { chapters } = getStore();
    expect(chapters).toHaveLength(2);
    expect(chapters[0].label).toBe("Intro");
    expect(chapters[0].timestamp).toBe(0);
    expect(chapters[1].label).toBe("Architecture");
    expect(chapters[1].timestamp).toBe(15000);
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
    expect(s.recordingDuration).toBe(0);
    expect(s.activeSegments).toHaveLength(0);
  });

  describe("video segments & trimming", () => {
    it("initSegments creates a single active segment", () => {
      getStore().initSegments(60000);
      const { activeSegments, recordingDuration } = getStore();
      expect(activeSegments).toHaveLength(1);
      expect(activeSegments[0].startMs).toBe(0);
      expect(activeSegments[0].endMs).toBe(60000);
      expect(activeSegments[0].deleted).toBe(false);
      expect(recordingDuration).toBe(60000);
    });

    it("setRecordingBlob initializes segments if duration is provided", () => {
      const fakeBlob = new Blob(["fake video content"]);
      getStore().setRecordingBlob(fakeBlob, 45000);
      const { activeSegments, recordingBlob, recordingDuration } = getStore();
      expect(recordingBlob).toBe(fakeBlob);
      expect(recordingDuration).toBe(45000);
      expect(activeSegments).toHaveLength(1);
      expect(activeSegments[0].endMs).toBe(45000);
    });

    it("splitSegmentAt splits a segment at the given time", () => {
      getStore().initSegments(60000);
      getStore().splitSegmentAt(20000);
      const { activeSegments } = getStore();
      expect(activeSegments).toHaveLength(2);
      expect(activeSegments[0].startMs).toBe(0);
      expect(activeSegments[0].endMs).toBe(20000);
      expect(activeSegments[1].startMs).toBe(20000);
      expect(activeSegments[1].endMs).toBe(60000);
    });

    it("toggleSegmentDeleted marks a segment as deleted and restores it", () => {
      getStore().initSegments(60000);
      const id = getStore().activeSegments[0].id;
      getStore().toggleSegmentDeleted(id);
      expect(getStore().activeSegments[0].deleted).toBe(true);
      getStore().toggleSegmentDeleted(id);
      expect(getStore().activeSegments[0].deleted).toBe(false);
    });

    it("trimStartAt deletes everything before playhead across multiple segments", () => {
      getStore().initSegments(60000);
      getStore().splitSegmentAt(10000);
      getStore().splitSegmentAt(20000);
      getStore().splitSegmentAt(40000);
      // Segments: [0, 10000], [10000, 20000], [20000, 40000], [40000, 60000]
      getStore().trimStartAt(25000);

      const { activeSegments } = getStore();
      // Seg 0 (0-10000) -> deleted
      expect(activeSegments[0].startMs).toBe(0);
      expect(activeSegments[0].endMs).toBe(10000);
      expect(activeSegments[0].deleted).toBe(true);

      // Seg 1 (10000-20000) -> deleted
      expect(activeSegments[1].startMs).toBe(10000);
      expect(activeSegments[1].endMs).toBe(20000);
      expect(activeSegments[1].deleted).toBe(true);

      // Seg 2 (20000-25000) -> deleted
      expect(activeSegments[2].startMs).toBe(20000);
      expect(activeSegments[2].endMs).toBe(25000);
      expect(activeSegments[2].deleted).toBe(true);

      // Seg 3 (25000-40000) -> active
      expect(activeSegments[3].startMs).toBe(25000);
      expect(activeSegments[3].endMs).toBe(40000);
      expect(activeSegments[3].deleted).toBe(false);

      // Seg 4 (40000-60000) -> active
      expect(activeSegments[4].startMs).toBe(40000);
      expect(activeSegments[4].endMs).toBe(60000);
      expect(activeSegments[4].deleted).toBe(false);
    });

    it("trimEndAt deletes everything after playhead across multiple segments", () => {
      getStore().initSegments(60000);
      getStore().splitSegmentAt(20000);
      getStore().splitSegmentAt(40000);
      // Segments: [0, 20000], [20000, 40000], [40000, 60000]
      getStore().trimEndAt(35000);

      const { activeSegments } = getStore();
      // Seg 0 (0-20000) -> active
      expect(activeSegments[0].startMs).toBe(0);
      expect(activeSegments[0].endMs).toBe(20000);
      expect(activeSegments[0].deleted).toBe(false);

      // Seg 1 (20000-35000) -> active
      expect(activeSegments[1].startMs).toBe(20000);
      expect(activeSegments[1].endMs).toBe(35000);
      expect(activeSegments[1].deleted).toBe(false);

      // Seg 2 (35000-40000) -> deleted
      expect(activeSegments[2].startMs).toBe(35000);
      expect(activeSegments[2].endMs).toBe(40000);
      expect(activeSegments[2].deleted).toBe(true);

      // Seg 3 (40000-60000) -> deleted
      expect(activeSegments[3].startMs).toBe(40000);
      expect(activeSegments[3].endMs).toBe(60000);
      expect(activeSegments[3].deleted).toBe(true);
    });

    it("getActiveRanges returns only non-deleted ranges", () => {
      getStore().initSegments(60000);
      getStore().splitSegmentAt(20000);
      getStore().splitSegmentAt(40000);
      const segs = getStore().activeSegments;
      getStore().toggleSegmentDeleted(segs[1].id);
      const ranges = getStore().getActiveRanges();
      expect(ranges).toHaveLength(2);
      expect(ranges[0].startMs).toBe(0);
      expect(ranges[0].endMs).toBe(20000);
      expect(ranges[1].startMs).toBe(40000);
      expect(ranges[1].endMs).toBe(60000);
    });
  });
});
