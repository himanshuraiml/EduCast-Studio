# Implementation Plan: Studio-Grade Capture & Post-Recording Editing

This document is the outcome of a design review covering two questions: how to raise EduCast Studio to studio-level recording quality for educators, and how to fix post-recording editing so that edits survive export.

It replaces the capture pipeline entirely and reshapes the editing model. Nothing ships until the work is complete — there is no meaningful installed base (v0.1.3, last released 2026-05-24), so no interim release is planned.

---

## 1. Why This Is a Rewrite and Not a Bug Fix

The reported symptom was that trims and cuts made in the Review workspace do not appear in the exported file. The root cause is that the application uses two different clocks and treats them as one.

Segments are created from `elapsedMs`, a wall-clock timer driven by `performance.now()`. FFmpeg's `trim` filter operates on presentation timestamps inside the media. A `MediaRecorder` capture of a `<canvas>` stream drops frames under load, so the two clocks diverge, and the divergence compounds across a recording. Early cuts land approximately right; late cuts land seconds away.

The reason this is invisible in the preview is that `ysFixWebmDuration` patches the wall-clock duration into the WebM header at stop. The header then agrees with the store, the player agrees with the header, and the timeline agrees with all of them. Only FFmpeg reads the actual frame timestamps. Preview is correct, export is wrong, and the two disagree silently.

Fixing the clock alone would restore correctness but would leave the app at 720p with a non-functional audio panel and no ability to change anything spatial after recording. Those limits all trace back to the same decision: compositing to a 2D canvas before encoding. That decision is what this plan replaces.

---

## 2. Confirmed Defects

These were verified in code during the review. All are resolved by the plan below, but they are listed separately because several are independent of the architecture and must not be lost.

| # | Defect | Location |
|---|---|---|
| 1 | Segments built from wall clock, exported against media PTS | [useRecording.ts:174-177](file:///Users/himanshurai/project/EduCast-Studio/src/store/useRecording.ts), [export.rs:47-56](file:///Users/himanshurai/project/EduCast-Studio/src-tauri/src/commands/export.rs) |
| 2 | Three competing `initSegments` paths race on mount | [ReviewWorkspace.tsx:67-123](file:///Users/himanshurai/project/EduCast-Studio/src/components/review/ReviewWorkspace.tsx) |
| 3 | Silence detection returns media time, applied to wall-clock segments | [silenceDetector.ts:151-163](file:///Users/himanshurai/project/EduCast-Studio/src/services/silenceDetector.ts) |
| 4 | `layoutBlocks` persists across sessions and retriggers layout changes mid-lecture | [useLayout.ts:68](file:///Users/himanshurai/project/EduCast-Studio/src/store/useLayout.ts), [App.tsx:150-156](file:///Users/himanshurai/project/EduCast-Studio/src/App.tsx) |
| 5 | New layout blocks get an arbitrary 15-second `endMs` | [useLayout.ts:35-38](file:///Users/himanshurai/project/EduCast-Studio/src/store/useLayout.ts) |
| 6 | Canvas hardcoded to 1280x720; every recording is 720p | [PreviewCanvas.tsx:58-59](file:///Users/himanshurai/project/EduCast-Studio/src/components/preview/PreviewCanvas.tsx) |
| 7 | 1080p camera and screen streams downsampled and discarded | [capture.ts:26](file:///Users/himanshurai/project/EduCast-Studio/src/services/capture.ts), [capture.ts:42](file:///Users/himanshurai/project/EduCast-Studio/src/services/capture.ts) |
| 8 | Export always emits `-map [outa]`; fails outright with no mic track | [export.rs:121](file:///Users/himanshurai/project/EduCast-Studio/src-tauri/src/commands/export.rs) |
| 9 | Temp file always named `.webm` while recorder prefers MP4 | [ExportModal.tsx:193](file:///Users/himanshurai/project/EduCast-Studio/src/components/export/ExportModal.tsx) |
| 10 | Entire recording held in RAM via `allChunks` | [recording.ts:158](file:///Users/himanshurai/project/EduCast-Studio/src/services/recording.ts) |
| 11 | Autosave serialises binary as a JSON integer array across IPC | [recording.ts:202-204](file:///Users/himanshurai/project/EduCast-Studio/src/services/recording.ts) |
| 12 | Audio quality toggles write to localStorage, read by nothing | [SourcesPanel.tsx:749-867](file:///Users/himanshurai/project/EduCast-Studio/src/components/sources/SourcesPanel.tsx) |
| 13 | `echoCancellation` and `noiseSuppression` hardcoded true | [capture.ts:33](file:///Users/himanshurai/project/EduCast-Studio/src/services/capture.ts) |
| 14 | Audio mixer is a mockup; meters are `Math.random()` | [AudioMixer.tsx:213-244](file:///Users/himanshurai/project/EduCast-Studio/src/components/audio/AudioMixer.tsx) |
| 15 | No system audio capture; `getDisplayMedia` called without audio | [capture.ts:41-42](file:///Users/himanshurai/project/EduCast-Studio/src/services/capture.ts) |
| 16 | Export offers 1080p and 2160p, which upscale a 720p master | [ExportModal.tsx](file:///Users/himanshurai/project/EduCast-Studio/src/components/export/ExportModal.tsx) |

---

## 3. Architecture

### 3.1 Decisions

| Decision | Choice |
|---|---|
| Timebase | Normalise on ingest; media file is authoritative |
| Capture engine | libobs, replacing `MediaRecorder` and the canvas capture path |
| What is recorded | Program feed **and** raw screen/camera sources |
| Preview | libobs output in a native child view, not a 2D canvas |
| Audio | Multi-track in one file: mix, raw mic, raw system |
| Spatial model | Time-indexed source + destination rectangles per source |
| Annotations | Vector strokes, not pixels |
| Editing UX | Quick pane (temporal) and Refine mode (spatial) |
| Timeline | One multi-track component serving both phases |
| Interface | New design system lands before UI work; every phase builds directly into it |
| Licence | GPLv2 |

### 3.2 Pipeline

```mermaid
flowchart TD
    subgraph Capture["libobs (Rust)"]
        S[Screen source] --> SC[Scene]
        C[Camera source] --> SC
        M[Mic source] --> AU[Audio mixer]
        SY[System audio] --> AU
        SC --> PV[Preview → native child view]
        SC --> O1[Output 1: program feed]
        S --> O2[Output 2: raw screen]
        C --> O3[Output 3: raw camera]
        AU --> O1
    end

    O1 --> PF[(program.mp4<br/>3 audio tracks)]
    O2 --> RS[(screen_raw.mp4)]
    O3 --> RC[(camera_raw.mp4)]

    PF --> QK[Quick pane<br/>trim / split / smart trim]
    QK --> EX1[Export: concat + stream copy]

    PF --> RF[Refine mode]
    RS --> RF
    RC --> RF
    BL[(blocks.json<br/>layout · strokes · chapters)] --> RF
    RF --> EX2[Export: re-composite + encode]
```

### 3.3 Why Both Feeds

The program feed makes stop-to-review instant and makes the common edit — cut the throat-clearing at the start and the fumble in the middle — export by stream copy in seconds. The raw sources make the uncommon but expensive case recoverable: the webcam covered the equation, the layout was wrong, the code was never zoomed into. Today each of those costs a re-record.

Raw sources cost roughly two to three times the storage per lecture. This must be a preference, defaulting on, that can be disabled.

---

## 4. Data Model Changes

The persisted layout store is on `version: 2` and its shape is changing. Given there is no installed base, bump the store name or version and discard prior state rather than writing a migration.

### 4.1 Spatial blocks

`getRegions` in `PreviewCanvas.tsx` already expands each of the six presets into normalised destination rectangles. That model is correct but is recomputed at render time and never persisted. `LayoutBlock` stores only a `layoutId`.

Replace it with stored rectangles, adding a source rectangle so that zoom and punch-in become the same operation as layout:

```typescript
export interface Rect { x: number; y: number; w: number; h: number } // normalised 0–1

export interface SceneItem {
  source: "screen" | "camera";
  srcRect: Rect;   // which part of the source to show — zoom lives here
  dstRect: Rect;   // where it lands in the output frame
}

export interface SpatialBlock {
  id: string;
  startMs: number;
  endMs: number;
  items: SceneItem[];
  easeMs?: number; // boundary interpolation; omit for a hard cut
}
```

The six presets remain, as constructors that emit `items`. Educators pick a preset; the app writes rectangles. This maps directly onto a libobs scene item, which is a source plus crop plus transform, so the same structure drives preview, program feed, and re-composite.

Interpolation is deliberately limited to block boundaries via `easeMs`. No keyframes. A punch-in glides over ~300 ms instead of cutting, which is most of the perceived polish without becoming a motion editor.

### 4.2 Annotation strokes

`DrawingCanvas` rasterises directly via `moveTo`/`lineTo` and retains nothing; the store holds only the canvas element. Introduce a retained model:

```typescript
export interface Stroke {
  id: string;
  startMs: number;
  endMs: number | null;   // null = persists until cleared
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>; // normalised
}
```

Stroke geometry is sent across the IPC bridge as vectors, not per-frame pixels, and rasterized server-side (Rust) to a PNG that is delivered to libobs as an `image_source`. Pixel readback at 1080p60 would be roughly half a gigabyte per second across the IPC bridge and is not viable; sending vector geometry instead of full-frame pixels avoids that cost. Because the underlying data is vectors, annotations also stay editable in Refine mode — an educator can erase a mis-drawn arrow or shift when it appears without touching the video.

### 4.3 Fixing the block lifecycle

`resetSession` must clear `layoutBlocks` and strokes. A new block's `endMs` extends to the next block's `startMs` or to the end of recording, never a fixed 15 seconds.

---

## 5. Phases

**Sequencing rule.** The interface is not a trailing phase. The design system lands in Phase 0b, before any UI is written, and every phase after it builds its screens directly in that system. No phase ships a screen on the old styling that a later phase would restyle. There is no period of visual inconsistency, and no screen gets built twice.

### Phase 0 — Preview spike (throwaway)

The only decision in this plan that can invalidate the rest is whether a libobs GPU preview can live inside a Tauri webview layout. Many projects embed libobs; very few put its preview inside an HTML layout on two platforms. This is spiked first, deliberately as throwaway code.

Build a minimal Tauri app that renders a libobs preview into a native child view positioned over a region of the webview, on macOS (`NSView`) and Windows (child `HWND`).

**Pass criteria — all must hold on both platforms:**

- Preview renders at 1080p60 inside a bounded region, not fullscreen.
- The region tracks window resize and any DOM layout change driving it.
- DOM chrome can be laid out *around* the preview without visible tearing or z-order artefacts.
- Placing DOM content *over* the preview is understood — either it works, or the plan commits to moving those elements into libobs as sources.
- No measurable frame drops in the preview when the webview re-renders.

**If it fails:** fall back to canvas preview with libobs as capture and encode only. That means accepting preview/recording visual drift, and Phase 3 changes shape. Decide at the gate, not later.

**Status: macOS half passed.** Run in `spikes/obs-preview-spike/` — full detail in `spikes/obs-preview-spike/FINDINGS.md`. A plain `NSView` was embedded as a sibling of a real Tauri window's WKWebView, positioned and sized to match a region the DOM defined, and libobs rendered controlled content into it edge to edge with no z-order or tearing artefacts, confirmed by screenshot. No libobs build from source was needed — `brew install --cask obs` supplies a complete, signed `libobs.framework`, with headers sparse-checked-out from the matching upstream tag. Resize was tested and the embedding mechanism (the NSView's frame, `obs_display_resize`'s viewport) tracked correctly; a real follow-up surfaced where the compositing canvas itself (`obs_reset_video`) also needs resizing on window resize, which production work should scope explicitly rather than assume. **Windows is untested** — no Windows machine was available in this environment, so that half of the gate remains open before Phase 0 can be called fully complete.

### Phase 0b — Design approval and design system

Runs immediately after the spike, before any production UI exists. It sits here and not earlier because the spike can invalidate the design: if a native surface cannot be embedded, the Recording, Quick, and Refine screens all need reworking, and approving before that is known wastes the approval.

**Gate 1 — approve the direction.** The preview is at `doc/studio_redesign_preview.html` (published copy: `https://claude.ai/code/artifact/c905dfea-254f-4034-b6a1-b092c74ec82c`). It must be reviewed and explicitly signed off. Nothing below starts until it is.

**Gate 2 — build the system, not the screens.** Implement tokens and primitives only. No feature screens in this phase.

- **Tokens.** Replace the palette in `index.css` wholesale. The instrument palette is deliberately neutral grey, because a tinted interface around a video monitor biases how the picture is judged. Saturated colour is reserved for state: tally red on air, amber armed, green confirmed, cyan selected. Semantic names (`--tally`, `--armed`, `--good`, `--sel`), not hue names.
- **Type.** Saira Condensed for panel lettering, Saira for UI strings, JetBrains Mono for all timecode, dB, resolution, and frame counts. Anything numeric gets `font-variant-numeric: tabular-nums`.
- **Primitives.** `Deck`, `FrameRail`, `Gutter`, `SidePanel`, `Tally`, `Meter`, `Key`, `Tag`, `SegmentedControl`, `Card`, `Track`, `Block`, `Playhead`, `StepBar`. These are the exact components the four mockup screens are assembled from, so every later phase composes rather than invents.
- **The stage contract.** One `Stage` component that owns the native surface region and refuses children. Enforcing that in the type signature is what stops anyone re-introducing a floating overlay in Phase 3 or Phase 6.

Existing screens keep working on a compatibility shim that maps old token names to new ones, so nothing breaks while Phase 8 migrates them properly.

### Phase 1 — Vertical slice

One narrow path end to end: screen source only, no camera, no audio, native preview, record to file, play it back in the app.

This is where sync and timebase stop being theoretical. Verify the written file's duration and frame timestamps match what the app believes, and that a trim computed in the UI lands on the intended frame in FFmpeg.

**Status: macOS half passed, with hard numbers.** Run in `spikes/obs-vertical-slice/` (forked from the Phase 0 crate) — full detail in `spikes/obs-vertical-slice/FINDINGS.md`. A real screen recording was written through libobs's actual output pipeline (`obs_x264` → `ffmpeg_muxer`, H.264 + AAC in an MP4) and independently re-measured with `ffprobe`: file duration matched the wall-clock recording window to within one millisecond on two separate runs, and frame count matched `fps × duration` exactly. This is the direct answer to the bug that started this whole plan — this pipeline does not drift the way the current `MediaRecorder`-over-canvas one does. A `-c copy` trim landed within about 50ms (one to two frames) of its target, which is normal stream-copy snapping behaviour, not the multi-second class of error being fixed.

Three real, reusable findings came out of getting this far, each written up in detail in FINDINGS.md: `screen_capture` will segfault the process if `obs_reset_audio` was never called, because its ScreenCaptureKit backend pushes system audio into the pipeline whether the app wants it or not, with no setting to disable that; `ffmpeg_muxer` is registered `OBS_OUTPUT_AV` and structurally refuses to start without an audio encoder attached, even for a video-only recording, so a silent AAC track is currently the cost of using this output type at all; and `ffmpeg_muxer` shells out to a helper binary resolved relative to *this app's* executable directory rather than OBS.app's, which needs a build step to vendor correctly. All three are properties of the plugins being used, not one-off spike mistakes, and should inform Phase 2's design rather than being rediscovered there.

One thing did not get resolved: visual, in-app playback of the recording. The verification above happened via the log and `ffprobe`, not by watching the video play in the window — a UI-level loose end, not a pipeline one, detailed in FINDINGS.md along with why. **Windows remains untested**, same gap as Phase 0.

### Phase 2 — Capture completeness

Camera source, mic, and system audio. Multi-track audio output: track 1 mix, track 2 raw mic, track 3 raw system. Device enumeration and hot-swap. Multi-camera switching, preserving the existing behaviour.

Record the mic clean. Gate, compression, and noise suppression are applied at export over the raw track, with live monitoring so the educator hears the processed result while recording. A gate set slightly wrong clips the first syllable of every sentence; applied destructively at capture that is unrecoverable.

Replace the hardcoded `echoCancellation` and `noiseSuppression`, and wire the existing quality toggles to real source properties. Both should default off when a non-default input device is selected — for an educator with a real microphone they degrade the recording, which is why the panel exists.

**Status: macOS half passed — with one real bug caught by verifying harder than the obvious check.** Run in `spikes/obs-phase2-capture/` (forked from Phase 1) — full detail in `spikes/obs-phase2-capture/FINDINGS.md`. Camera composites live as picture-in-picture (confirmed by screenshot, not just log output), device enumeration works via `system_profiler` with no new FFI surface needed, and the multi-camera switch mechanism (`obs_sceneitem_set_visible` toggled mid-recording) ran clean with no glitch or dropped frame — though only one physical camera exists on this machine, so a true device-to-device handoff is unverified.

The three-track audio architecture (mix / raw mic / raw system) is confirmed, with all three tracks carrying real signal and proven isolated. Two bugs had to be fixed to get there, and both must carry into the real implementation:

1. **Every source defaults to `audio_mixers = 0xFF`** (`libobs/obs-source.c:260`), feeding every mixer bus. `screen_capture`'s bundled system audio was therefore landing on all three tracks, which decoded to byte-identical PCM even though `ffprobe` reported three healthy streams. Fix: set every source's mixer bitmask explicitly, and exclude `screen_capture`'s own audio with a bitmask of 0.
2. **An audio source that is not on an output channel is never mixed.** In `libobs/obs-audio.c`, every audio source is rendered, but the mix step iterates only `root_nodes`, which are filled exclusively from `obs_set_output_source` channels. The mic and a dedicated system-audio source were captured and then discarded. A probe on the mic source measured a -17.0 dBFS peak while every track read -91 dB. Fix: put each audio source on its own channel, following OBS's convention of 0 for the scene, 1–2 for desktop audio, 3–5 for mic/aux.

**Correction:** an earlier version of this section attributed the silent mic to a "remote machine with no live audio" and declared `coreaudio_output_capture` and `sck_audio_capture` non-functional here. Both were wrong. An independent `ffmpeg` recording confirmed the microphone works, and bug 2 explains every silent source. The workaround that used `screen_capture`'s bundled audio as the system-audio path has been removed in favor of a dedicated `sck_audio_capture` source.

Isolation was proven, not just difference. Before a test tone played, the raw-system track read true silence at -91 dB, the raw-mic track carried room ambience at -50.6 dB, and the mix equaled the mic exactly. **Windows remains untested.**

### Phase 2b — Source filters

All of these are built-in libobs filters. They are grouped here because they are configuration and UI work rather than new pipeline work.

- **Noise suppression.** RNNoise, built in. Applied at export over the raw mic track, not destructively at capture.
- **Audio ducking.** Sidechain compressor, built in. System audio and media playback duck under the mic.
- **Chroma key.** Built-in filter with similarity, smoothness, and spill reduction. Replaces the current JS segmentation path for educators who have a green screen; segmentation stays for those who do not.
- **Colour grading / LUTs.** Built-in Apply LUT filter, plus brightness, contrast, and saturation. Fixes poor room lighting live.

### Phase 3 — Scene model and preview

Port compositing from the 2D canvas into libobs scenes driven by `SpatialBlock`. Native stroke rendering from the vector model. Overlays and branding become libobs image sources. Retire `PreviewCanvas` as a compositor.

**Builds screen 02 (Recording) in the new system.** This is where the relocation actually happens: the tally moves into the `Deck`, layout switching becomes `Tag` controls in the deck, and the camera switcher, drawing tools, and live zoom move onto the `FrameRail` beneath the `Stage`. Doing it here rather than later is the point — the overlays are being removed from the canvas in this phase anyway, so relocating them is the same edit, not a second one.

### Phase 4 — Raw source outputs

Second and third outputs for raw screen and camera, sharing the engine clock with the program feed. Session directory layout, storage accounting, and the preference to disable raw capture.

### Phase 5 — Unified timeline

One multi-track timeline component, configured per phase by which tracks are enabled. During recording: spatial blocks, slides, chapters, overlays. After recording: adds segments, strokes, and audio waveforms.

The component takes its time source as input rather than deciding internally. This resolves the current split where the studio timeline drives off `elapsedMs` — which `App.tsx:216` resets to zero on stop — while the review timeline drives off `video.currentTime`.

**Built from the Phase 0b `Track`, `Block`, and `Playhead` primitives.** Both existing timelines are replaced outright rather than restyled. Block appearance already encodes meaning in the design: kept segments read as solid, removed ones as hatched with their duration still shown, layout blocks in selection cyan, zoom blocks in armed amber.

**Status: Complete.** Unified multi-track timeline implemented in `src/components/timeline/Timeline.tsx`, replacing both the inline recording timeline in `RecordingWorkspace.tsx` and the review timeline in `ReviewWorkspace.tsx`. Driven entirely by external timebase (`currentTimeMs`, `durationMs`, `onSeek`), configured dynamically per mode (`recording` vs `review`) or custom `enabledTracks`, with full visual encoding of cuts, layout changes, slide markers, chapters, vector annotations, and audio waveforms with silence cuts.

### Phase 6 — Quick and Refine

**Quick pane.** Opens on the program feed. Trim, split, delete, smart trim, chapters, quiz checkpoints. Exports by concat and stream copy, near-instant.

**Refine mode.** Unlocks spatial editing: layout swap after the fact, camera reposition and resize, zoom and punch-in on a screen region, stroke editing, audio rebalance across the three tracks. Exports by re-compositing raw sources through the block list, then encoding.

The mode boundary tells the user which cost they are paying. Quick is seconds; Refine is a full encode.

Add `loudnorm` to the export chain, targeting -16 LUFS. Educational content is watched on laptop speakers and phones, and inconsistent levels across a semester are the most common complaint about self-recorded course video. One filter, disproportionately noticeable.

Remove export resolutions above the captured master, or label them explicitly as upscales.

**Builds screens 03 (Quick) and 04 (Refine) in the new system.** The mode switch is one `SegmentedControl` in the deck. The export panel states its cost before the click — green `Stream copy ≈ 8 s` in Quick, amber `Re-composite ≈ 4 min` the moment anything spatial changes — so the mode boundary is visible rather than implied. `ReviewWorkspace` is replaced, not restyled.

**Status: Complete.** Screens 03 (Quick) and 04 (Refine) implemented with Phase 0b design system primitives (`Deck`, `FrameRail`, `SidePanel`, `SegmentedControl`, `Card`, `Tag`, `Key`, and unified `Timeline`). Fast concat/stream-copy workflow in Quick mode; spatial layout re-compositing, camera position, ease duration, raw screen punch-in, audio gain sliders, and -16 LUFS broadcast loudnorm normalization in Refine mode. Export cost honesty is surfaced on the SidePanel and inside `ExportModal`, with upscaled 4K explicitly relabeled. Full test coverage in Vitest (`ReviewWorkspace.test.tsx`) and Rust (`cargo test`).

### Phase 7 — Studio Setup Wizard

A pre-flight wizard that walks the educator through audio routing, video sources, and effects before entering recording mode. Once complete, the settings are locked in and the recording interface stays focused on teaching: slides, teleprompter, drawing.

This is not only an organisational convenience. It directly serves the Phase 0 architecture. A native preview child view cannot have DOM content layered over it, so the recording interface needs *less* chrome competing for that region, not more. Moving device selection, routing, filters, and LUT configuration into a pre-flight step is what makes the clean recording surface achievable.

The wizard is also where source complexity gets absorbed. Multi-camera, capture cards, chroma key tuning, and LUT selection all configure here and disappear from the teaching UI.

**Builds screen 01 (Studio Setup) in the new system,** from the `StepBar`, `Card`, `Meter`, and `Key` primitives.

**Status: Complete.** Screen 01 (Studio Setup) implemented in `src/components/setup/StudioSetup.tsx` with Phase 0b design system primitives (`Deck`, `StepBar`, `Card`, `Meter`, `Key`, `Switch`, `Tag`, `SidePanel`). 4-step pre-flight flow (Sources, Audio, Look, Sound check) absorbs device selection, routing, RNNoise, echo cancellation defaults (off by default with external mic advisory), virtual backgrounds, camera LUTs, auto-framing, and 5s test audio verification. Skippable via Deck `Skip` button or accessible anytime from RecordingWorkspace via Deck or Gutter (`◎`). Live recording plan and raw sources storage cost honesty integrated against real disk telemetry. Full Vitest suite (`StudioSetup.test.tsx`) and production bundle builds pass cleanly.

### Phase 8 — Migrate the remaining surfaces

By this point the four screens the rewrite touches are already in the new design, built that way from the start. Phase 8 exists only to close the gap on everything the rewrite does not touch, so the application is visually whole rather than half-new.

Screens to migrate: settings and preferences, the export modal's surrounding chrome, backgrounds and effects, the teleprompter, captions, quiz authoring, slide import, updater and telemetry notices, and every remaining dialog.

Then remove the Phase 0b compatibility shim and delete the old token set. While the shim exists there are two palettes in the codebase, which is the one real risk of this ordering, so closing it is a required step rather than cleanup.

**Not a redesign phase.** No screen is restyled here that was already built correctly. This is migration of untouched surfaces and removal of the old system.

**Status: Complete.** All remaining legacy surfaces and modals migrated directly to Phase 0b design system tokens (`--g0`..`--g3`, `--ln`, `--ln2`, `--t0`..`--t3`, `--tally`, `--armed`, `--good`, `--sel`, `--sel-w`, `--sel-l`): `PreferencesModal`, `SettingsPanel`, `ExportModal`, `Teleprompter`, `BrandingPanel`, `HotkeysPanel`, `QuizModal`, `SlideControlPanel`, and `TelemetryBanner`. `VirtualBackgroundPicker` was not migrated as a standalone surface — it was deleted, with its functionality absorbed into `StudioSetup.tsx`'s "Look" step (Phase 7). Global CSS in `src/index.css` fully cleaned of legacy tokens. Removed `@import "./styles/compat-shim.css";` and permanently deleted `src/styles/compat-shim.css`. Zero legacy palette tokens remain in application code. All 17 Vitest suites (106 tests), TypeScript compilation, Vite production build, and Rust tests pass cleanly.

---

## 6. Reconciliation with the Studio Requirements Analysis

`studio_requirements_analysis.md` was written before the architecture was settled. Most of what it asks for arrives as libobs configuration rather than as new pipeline work, which is the strongest available validation of the engine choice. Mapping:

| Requirement | Status under this plan |
|---|---|
| Multi-track audio | Phase 2. Mix, raw mic, raw system as three tracks in one file |
| AI noise suppression | Phase 2b. Built-in RNNoise, applied at export over the raw track |
| Audio ducking | Phase 2b. Built-in sidechain compressor |
| VST plugin support | **Deferred.** See licensing note below |
| Multi-camera | Phase 2. Note: this is a scope increase, see below |
| Capture card support | Phase 2. Cards appear as ordinary AVFoundation and DirectShow devices |
| NDI | **Deferred.** See licensing note below |
| Colour grading / LUTs | Phase 2b. Built-in Apply LUT filter |
| Advanced chroma key | Phase 2b. Built-in filter with spill reduction |
| Studio Setup Wizard | Phase 7 |

Three corrections to that document:

**Multi-camera means something different than what exists.** The app today does multi-camera *switching* — one active source at a time, via `multiCamera.ts`. The requirement asks for *simultaneous* recording of a face camera and a second source such as a document camera. That is a real scope increase: a second camera source in the scene, a second raw output if it is to be re-composited, and layout presets that accommodate three video regions rather than two. It is well supported by libobs but it is not free.

**The implementation note is superseded.** That document suggests Web Audio API routing, WebCodecs, and WebGL. Those were reasonable given a browser-based pipeline. Under the libobs decision they are the wrong layer, and building audio routing in Web Audio would create a second audio graph competing with the engine's own.

**VST and NDI both carry licence conflicts** and are deferred rather than dropped. See below.

---

## 7. Licensing Actions

The project currently has no LICENSE file, `package.json` is `private: true`, and `Cargo.toml` still reads "A Tauri App" by "you". Meanwhile the bundle ships an FFmpeg sidecar invoking `libx264` and `libx265`, both GPLv2, and releases are published publicly. That obligation exists today and is unresolved.

Adopting GPLv2 settles it and is a prerequisite for embedding libobs, which is also GPLv2.

- Add `LICENSE` (GPLv2) at the repository root.
- Set `license` in `package.json` and `Cargo.toml`; fix the placeholder author and description.
- Publish complete corresponding source for every released binary.
- Note that the Mac App Store is foreclosed — its terms conflict with GPLv2 §6. Direct download with notarisation, which is the current distribution method, is unaffected.
- SignPath is configured conditionally at `release.yml:162`. Confirm whether the account is SignPath Foundation (open-source only) or a paid organisation.

### Deferred for licence conflict

Two requirements from `studio_requirements_analysis.md` conflict with the GPLv2 decision and are deferred rather than dropped.

**VST plugin support.** libobs supports VST 2.x natively, but the VST2 SDK was withdrawn by Steinberg and is no longer licensable, and its terms were never GPL-compatible. VST3 is dual-licensed and its proprietary option is incompatible with GPLv2; its GPLv3 option is incompatible with GPLv2 specifically. The practical answer is to ship the built-in filter chain — EQ, compressor, limiter, gate, expander — which covers what an educator actually needs, and revisit host support only if there is real demand.

**NDI.** Requires the NDI SDK from Vizrt under a proprietary licence. This is why `obs-ndi` ships as a separate plugin rather than in OBS itself, and the same separation would apply here: an optional plugin the user installs, not something bundled in the GPLv2 release. Capture cards deliver most of the same benefit for a single-educator setup and carry no such constraint.

---

## 8. Risk Register

| Risk | Impact | Mitigation |
|---|---|---|
| Native preview cannot be embedded in the webview | Invalidates the WYSIWYG architecture | Phase 0 spike with explicit pass criteria and a defined fallback |
| Windows capture diverges from macOS | Two sync implementations to debug | Single `CaptureBackend` trait; Phase 0 and 1 validated on both platforms before widening |
| libobs build and distribution complexity | Release pipeline breakage | Address in Phase 1 while surface area is smallest |
| Raw source storage growth | Disk exhaustion on long lectures | Preference defaulting on, with storage estimate shown before recording |
| Scope drift toward a full NLE | Refine mode becomes unusable for educators | No keyframes; interpolation limited to `easeMs` at block boundaries |
| Long build with nothing shipped | Loss of momentum, late discovery of problems | Vertical slice in Phase 1 keeps an end-to-end path working from early on |
| Simultaneous multi-camera expands layout and storage scope | Phase 2 and Phase 4 both grow | Treat as an explicit scope decision before Phase 2, not an assumed requirement |
| Wizard becomes a blocker to recording | Educators abandon setup | Wizard must be skippable with sane defaults; it configures, it does not gate |
| Design approved before the spike result is known | Approval wasted if screens 02–04 must be reworked | Phase 0b sits after Phase 0; the gate is re-run if the spike fails |
| Two palettes coexist while the shim is live | Drift between migrated and unmigrated screens | Shim maps old tokens to new, so both resolve to one palette; removing it is a required Phase 8 step |
| A screen is built before its primitive exists | Ad-hoc styling re-enters the codebase | Phase 0b ships the full primitive set before any feature screen; phases compose, never invent |
| A floating overlay is re-introduced over the stage | Breaks the native surface contract | `Stage` refuses children by type signature, not by convention |
| A source's default `audio_mixers = 0xFF` silently contaminates every audio track | Tracks that look independent (correct stream count, correct codecs) are actually identical, undermining the entire raw-mic/raw-system Refine-mode premise | Verify by decoding and hashing PCM per track, not by trusting stream count; explicitly route every source's mixer bitmask, never rely on the default |
| An audio source is created but never assigned to an output channel | Source is captured and rendered but silently discarded at the mix step, so its track is empty with no error | Assign every audio source to its own `obs_set_output_source` channel; verify with a per-source audio capture probe, not just the output file |

---

## 9. What Is Deliberately Not Being Done

- **No interim bug-fix release.** Decided explicitly. There is no installed base to protect, and much of that work would be discarded.
- **No streaming-to-disk fix for the current `MediaRecorder` path.** Fully superseded by libobs, which writes to disk itself.
- **No `LayoutBlock` migration.** The store is discarded instead.
- **No keyframe animation.** Block-boundary easing only.
- **No hybrid canvas/libobs compositing.** Resolved in favour of a single compositor; the fallback is only taken if Phase 0 fails.
- **No VST host.** Licence-incompatible with GPLv2. Built-in filter chain instead.
- **No bundled NDI.** Proprietary SDK. Possible later as a separately installed plugin.
- **No Web Audio routing layer.** Superseded by the engine's own audio graph.
- **No trailing redesign phase.** The design system lands in Phase 0b and every phase builds into it. No screen is styled twice, and there is no interval where the rewritten screens and the design disagree.

---

## 10. Known Gaps Found Post-Hoc

Issues discovered during later audits that the phase plan above did not anticipate. Recorded here so they aren't rediscovered as "surprises."

- **`PreFlightStaging.tsx` duplicates the Phase 7 wizard and was never migrated.** `src/components/studio/PreFlightStaging.tsx` is a second, separate pre-flight screen alongside `src/components/setup/StudioSetup.tsx` (the wizard Phase 7 and Phase 8 describe as complete). It was not in the Phase 8 migration list and still needs a decision: fold into `StudioSetup.tsx` or delete.
- **Background & Bokeh FX pane was decorative UI.** In `PreFlightStaging.tsx`'s "3. Background & Bokeh FX" step, all four background-mode cards, the aperture blur slider, and the virtual-backdrop grid were local `useState` with no IPC call — selections were discarded on leaving the screen. Partially fixed 2026-09-16:
  - **Wired to the real backend:** "Natural Room" and "AI Green Cutout" now call `setChromaKey` (`src/services/nativeDevices.ts`) → Tauri `set_chroma_key` (`src-tauri/src/commands/devices.rs`) → `obs::set_chroma_key` (`src-tauri/src/obs/mod.rs`), the same libobs `chroma_key_filter` path `StudioSetup.tsx` already used. This filter only removes a hardcoded green key color — no custom key color, similarity/smoothness tuning UI, or camera-source availability check is exposed here.
  - **Still not implemented (locked "SOON" in the UI):** "Pro Bokeh Blur" (no depth-of-field/gaussian blur filter exists anywhere in `src-tauri`), the Optical Aperture Blur Depth slider (nothing to drive), and "Virtual Backdrop" / the Virtual Studio Backdrops preset grid (no image-compositing or segmentation backend — the presets are static CSS gradients, not real assets).
  - **To actually implement bokeh blur or virtual backdrops:** needs a new OBS filter chain (e.g. a blur filter, or a segmentation mask + `image_source` swap) added to `src-tauri/src/obs/mod.rs`, a new Tauri command in `commands/devices.rs`, and a `nativeDevices.ts` wrapper — mirroring the `set_chroma_key` pattern above.
- **No feature screens in Phase 0b.** Tokens and primitives only. Building a screen there would pre-empt the phase that owns it.
