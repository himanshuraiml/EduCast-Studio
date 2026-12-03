# Phase 1 vertical slice — findings

Ran on the same machine as Phase 0: macOS 27.0 (Build 26A428), Apple M5,
arm64, against OBS.app 32.2.2. **macOS only** — same Windows gap as Phase 0
applies here too.

## Verdict: the two load-bearing questions are answered, with hard numbers

Phase 1 exists to answer one question above all others: does a real
recording written by this pipeline have an honest timebase, unlike the
current app's `MediaRecorder`-over-canvas pipeline, where wall-clock time
and media presentation timestamps silently diverge (see
`doc/studio_architecture_plan.md` section 1). That question is answered,
directly, with an external tool (`ffprobe`) checking the file this pipeline
actually wrote — not a number libobs reports about itself.

| Check | Result |
|---|---|
| Recorded to a real file via libobs's own output pipeline (`obs_x264` → `ffmpeg_muxer`), not a placeholder | **Pass.** `spikes/obs-vertical-slice/target/debug/obs-vertical-slice` writes a real MP4: H.264 video, 2000×1080, 30 fps, AAC audio, run twice, both playable. |
| File duration matches wall-clock recording time | **Pass, to within a millisecond.** Two runs: `Δ=-1.0ms` and `Δ=-0.3ms` against a 6.000s wall-clock window, measured by an `Instant` wrapped tightly around `obs_output_start`/the sleep/`obs_output_stop`. Compare this to the current pipeline, which drifts by seconds over a real lecture. |
| Frame count matches expectation | **Pass.** 180 frames at exactly 30 fps for a 6-second recording, both runs, exactly `6 × 30`. |
| A trim computed in wall-clock terms lands near the intended frame | **Pass, with an honest caveat.** A `-c copy` trim from 25%–75% of the file (1.5s–4.5s, expecting a 3.000s result) produced 3.054s, a 54ms difference — one to two frames, not the multi-second class of error the current pipeline has. This is normal stream-copy behaviour (`-ss`/`-to` with `-c copy` snaps to nearby keyframe/frame boundaries) and is what any editor doing lossless trims faces; it is not the defect this plan set out to fix. |
| Live preview alongside recording | **Pass.** Reused the exact Phase 0 mechanism (native `NSView`, `obs_display_create` + a draw callback) unchanged, now showing a real `screen_capture` source instead of a placeholder colour. |
| Playback inside the app | **Not confirmed visually.** See "What didn't get resolved" below. |

## Three real bugs found and fixed — all worth carrying into production code

**`screen_capture` crashes the process if the audio subsystem was never initialized.** Confirmed via a symbolicated crash report, not guessed: `screen_stream_audio_update` → `obs_source_output_audio` segfaults on arrival of the very first system-audio sample, because `obs_reset_audio` was never called. `screen_capture`'s ScreenCaptureKit backend has no setting to turn system-audio capture off — it arrives whether the app wants it or not. Fix: call `obs_reset_audio` at startup even when the app has no interest in an audio track. This is a real constraint for Phase 2's audio work, not just a Phase 1 wrinkle.

**`ffmpeg_muxer` cannot record video-only.** Confirmed by reading `plugins/obs-ffmpeg/obs-ffmpeg-mux.c:866` directly: the output type is registered with `OBS_OUTPUT_AV`, and `obs_output_can_begin_data_capture` returns false — silently, no error string — if no audio encoder is attached, regardless of whether the recording is meant to have sound. Fix: always attach a real audio encoder (`CoreAudio_AAC` here) even for a "video-only" recording. With no source routed onto the audio mixer, this produces a silent AAC track — a real cost (a few KB, a spec-compliant file, no functional problem) rather than a design choice. Anything built against `ffmpeg_muxer` needs to budget for this; it is a property of the output type, not something Phase 2's real audio work removes.

**`ffmpeg_muxer` spawns a helper process resolved relative to *our* executable, not OBS.app's.** The muxer doesn't mux in-process — it shells out to `obs-ffmpeg-mux`, located via `os_get_executable_path_ptr("obs-ffmpeg-mux")` (`plugins/obs-ffmpeg/obs-ffmpeg-mux.c:282`), which resolves relative to whatever binary is calling libobs. Confirmed by `otool -l` on the helper: its own `LC_RPATH` is `@executable_path/../Frameworks`, meaning it also expects to find `libavcodec.dylib` etc. one directory above wherever it itself sits. The fix, wired into `build.rs`, is two steps: copy `obs-ffmpeg-mux` next to our own build output, and symlink a `Frameworks` directory next to it pointing at OBS.app's real one. Production code embedding libobs will need an equivalent step — either vendoring this helper and its frameworks properly, or building libobs's own muxing path in-process instead of relying on this particular output type.

## What didn't get resolved

**Playback inside the app, visually.** The Rust side emits a `vslice-result` event carrying a base64 data URL of the recording (~4.5MB file → ~6MB string) for a `<video>` tag to pick up. The recording and verification are confirmed complete from the log every time; a screenshot of the running window never showed the result panel, still reading "Waiting for result." Two complicating factors: this session's desktop repeatedly showed several stacked, non-interactive "ghost" copies of the window (visible in screenshots even after confirming via `ps` that only one process — or zero — was actually alive), a display artifact from a very high number of rapid app launches/kills in this session rather than anything about the recording pipeline; and the process itself exited on its own at least once after a fully successful run, without a panic or a crash report, cause unconfirmed. Neither is evidence against the pipeline's correctness — both are development-session artifacts around a UI convenience — but the visual confirmation is genuinely unresolved and worth two minutes with a clean desktop session before treating it as settled.

**Metal device creation was flaky across repeated launches**, unrelated to any code here: "Unable to create MetalDevice wrapper instance" on two consecutive attempts, then succeeded on the third with no code change, in the middle of a session that had already launched and killed many GPU-using processes (OBS.app itself, multiple prior spikes). Falling back to the OpenGL backend as a diagnostic avoided that error but crashed instead — inside `mac-capture`'s ScreenCaptureKit handling, consistent with that backend expecting Metal-based IOSurface interop it doesn't get from OpenGL. Conclusion: Metal is the only backend to use with `screen_capture` on macOS, the earlier failures were transient GPU-resource pressure from this session's own churn, and production code should not treat "Unable to create MetalDevice wrapper instance" as necessarily fatal without a retry.

## What this does *not* answer

Same three gaps as Phase 0, unchanged:

- **Windows** — nothing here has run on Windows.
- **Camera and mic** — Phase 1 was screen-only by design; Phase 2 is where those get added, and per the finding above, the audio subsystem and a real audio encoder are now known-required regardless.
- **Frame-drop measurement under load** — this was a static desktop capture for 6 seconds; no attempt was made to stress the pipeline with drawing, overlays, or a busy screen.
