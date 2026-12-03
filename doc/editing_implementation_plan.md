# Implementation Plan: Video Trimming & Split-Delete Editor

This document outlines the technical plan for adding basic editing features (Video Trimming and Split & Delete) to the EduCast-Studio application. These features allow creators to trim the start/end and cut out unwanted sections of their lecture recordings prior to exporting them.

---

## 1. Architectural Overview & State Machine

We will introduce a post-recording "Review & Edit" workspace. Instead of immediately returning to the idle recording screen when a recording stops, the application transitions to a reviewing state. The recorded blob is loaded into a video preview player, and the timeline displays segments of the clip.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Recording : Start Recording
    Recording --> Paused : Pause
    Paused --> Recording : Resume
    Recording --> Reviewing : Stop Recording
    Paused --> Reviewing : Stop Recording
    Reviewing --> Idle : Discard Session
    Reviewing --> Exporting : Export with Cuts
    Exporting --> Idle : Export Complete / Cancel
```

---

## 2. Proposed Changes

### 2.1 Core State & Types

#### [types/index.ts](file:///Users/himanshurai/project/EduCast-Studio/src/types/index.ts)
- Extend `RecordingState` to include `"reviewing"`:
  ```typescript
  export type RecordingState = "idle" | "recording" | "paused" | "reviewing";
  ```
- Define `VideoSegment` structure:
  ```typescript
  export interface VideoSegment {
    id: string;
    startMs: number;
    endMs: number;
    deleted: boolean;
  }
  ```

#### [store/useRecording.ts](file:///Users/himanshurai/project/EduCast-Studio/src/store/useRecording.ts)
- Manage active and cut segments for the editor:
  ```typescript
  activeSegments: VideoSegment[];
  setSegments: (segments: VideoSegment[]) => void;
  splitSegmentAt: (timeMs: number) => void;
  toggleSegmentDeleted: (id: string) => void;
  trimStartAt: (timeMs: number) => void;
  trimEndAt: (timeMs: number) => void;
  ```

---

### 2.2 Frontend Components

#### [components/review/ReviewWorkspace.tsx](file:///Users/himanshurai/project/EduCast-Studio/src/components/review/ReviewWorkspace.tsx) [NEW]
- Create a dedicated component containing:
  - **Video Player**: Plays the recorded WebM file via `URL.createObjectURL(blob)`.
  - **Playhead Skipping**: Listens to the `timeupdate` event. If the playhead enters a deleted segment (e.g., `deleted: true`), it automatically jumps (`currentTime`) to the start of the next active segment.
  - **Timeline Editor**:
    - Renders all segments of the video, showing their relative widths based on duration.
    - Excluded/deleted segments are visually greyed out/dashed.
    - Allows selecting a segment, splitting at the playhead position, or marking it as deleted.
  - **Toolbar Controls**:
    - **Split at Playhead**: Splits the active segment at the current video playback time.
    - **Exclude Segment**: Excludes the selected segment.
    - **Trim Start**: Splits the segment at the current time and marks all segments before it as deleted.
    - **Trim End**: Splits the segment at the current time and marks all segments after it as deleted.
  - **Actions**:
    - **Back to Studio / Discard**: Prompts the user before discarding the session and returning to the idle recorder.
    - **Export**: Opens the updated export modal.

#### [components/export/ExportModal.tsx](file:///Users/himanshurai/project/EduCast-Studio/src/components/export/ExportModal.tsx)
- Retrieve the active segments list from the store.
- Include active segments in the `ExportRequest` payload sent to the Tauri backend:
  ```typescript
  const activeRanges = activeSegments
    .filter(seg => !seg.deleted)
    .map(seg => ({ startMs: seg.startMs, endMs: seg.endMs }));
  ```
- Warn the user in browser preview mode that trimming/cuts are only applied during Tauri exports.

#### [App.tsx](file:///Users/himanshurai/project/EduCast-Studio/src/App.tsx)
- Modify `handleStopRecording` to transition `state` to `"reviewing"` instead of `"idle"`.
- Conditionally render `ReviewWorkspace` when `state === "reviewing"` instead of the main studio dashboard.

---

### 2.3 Tauri Rust Backend

#### [src-tauri/src/commands/export.rs](file:///Users/himanshurai/project/EduCast-Studio/src-tauri/src/commands/export.rs)
- Update `ExportRequest` to receive active segments:
  ```rust
  #[derive(Debug, Serialize, Deserialize, Clone)]
  pub struct VideoSegment {
      pub start_ms: u64,
      pub end_ms: u64,
  }

  #[derive(Debug, Serialize, Deserialize)]
  pub struct ExportRequest {
      // ... existing fields ...
      pub active_segments: Option<Vec<VideoSegment>>,
  }
  ```
- Construct an FFmpeg `-filter_complex` string to trim and join the active video/audio segments:
  For each segment $i$ with start time $S_i$ and end time $E_i$ (converted to seconds):
  ```
  [0:v]trim=start=S_0:end=E_0,setpts=PTS-STARTPTS[v0]; [0:a]atrim=start=S_0:end=E_0,asetpts=PTS-STARTPTS[a0];
  [0:v]trim=start=S_1:end=E_1,setpts=PTS-STARTPTS[v1]; [0:a]atrim=start=S_1:end=E_1,asetpts=PTS-STARTPTS[a1];
  [v0][a0][v1][a1]concat=n=2:v=1:a=1[v_concat][a_concat]
  ```
- Map the concatenated outputs `[v_concat]` and `[a_concat]` as the final video/audio streams. If a watermark or subtitles are enabled, chain them onto `[v_concat]` before writing to the output file.

---

## 3. Verification & Validation Plan

### 3.1 Automated Testing
- Compile and run backend tests:
  ```bash
  cargo test --manifest-path src-tauri/Cargo.toml
  ```
- Validate frontend compilation:
  ```bash
  npm run build
  ```

### 3.2 Manual Testing Steps
1. Record a short lecture clip of approximately 30 seconds.
2. Click the **Stop Recording** button.
3. Confirm the screen transitions to the **Review & Edit Workspace** and the video loads.
4. Drag the playhead to 10 seconds and click **Split**.
5. Drag the playhead to 20 seconds and click **Split**.
6. Select the middle segment (10s to 20s) and click **Exclude**.
7. Play the video from the beginning and verify the player automatically seeks from 10s directly to 20s.
8. Click **Export**, choose a location, and let FFmpeg transcode.
9. Open the resulting video file and verify the duration is exactly 20 seconds, with the middle 10 seconds successfully removed.
