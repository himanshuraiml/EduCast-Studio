# LLM Council Transcript: EduCast Studio Architecture & Production Readiness

**Date:** 2026-09-18  
**Topic:** Is the current implementation the correct way to build this application, and what is the path to make it production-ready?  
**Target:** EduCast Studio (`educast-studio` v0.1.3 / Tauri v2 + libobs + React 19)

---

## 1. Context & Framed Question

### Enriched Workspace Context
- **Product Vision:** Instrument-grade desktop recording and editing workstation for educators (STEM lectures, slides, coding).
- **Core Architecture Shift:**
  - *Previous v0.1.3 implementation:* Web-based `MediaRecorder` + HTML `<canvas>` 2D compositing.
  - *Identified Root Defects:* Wall-clock vs PTS drift causing cut/trim export desync, 720p canvas bottleneck, dropped frames under load, memory ballooning in `allChunks`, mocked audio meters, and no system audio.
  - *Current In-Progress Architecture:* Native `libobs` engine in Rust (`src-tauri/src/obs/`) embedding preview into an NSView (`embed_macos.rs`), multi-track recording (`program.mp4`, `screen_raw.mp4`, `camera_raw.mp4` with discrete audio tracks), Quick (stream-copy concat) + Refine (re-composite) editing modes.
- **Current State of Repository:**
  - TypeScript: passes `tsc --noEmit` cleanly.
  - Tests: 19/19 test files (120 unit tests) passing in Vitest.
  - Rust: `cargo check` compiles but emits ~195 warnings (deprecated Cocoa APIs, unused functions, dead code).
  - Platform limitation: `embed_macos.rs` is macOS-only; Windows support in `Cargo.toml` is absent/deferred despite Windows installers cited in `README.md`.
  - Uncommitted workspace with massive diff over 50 files.

### The Framed Question
> **"Is the current architecture (Tauri v2 + libobs C-FFI embedded native surface + React 19/Zustand UI + multi-track recording + dual-pass FFmpeg export) the correct architectural foundation for EduCast Studio, and what concrete technical, architectural, and operational steps are required to take it from this experimental state to a rock-solid, production-ready desktop product?"**

---

## 2. Independent Advisor Responses

### Advisor 1: The Contrarian
You are attempting to build an in-process OBS Studio inside a Tauri webview app via unsafe raw C FFI (`src-tauri/src/obs/mod.rs` is nearly 70,000 bytes of manual FFI). This is an architectural minefield. 

Here is why this can break in production:
1. **Crash Blast Radius:** In-process C FFI with libobs means any pointer mistake, race condition during scene teardown, or driver quirk crashes the entire operating system process. The educator loses their 50-minute lecture immediately. In OBS, crashes happen in native C++ plugins; in your app, it kills the Tauri app and webview instantly.
2. **Packaging & Notarization Hell:** macOS Hardened Runtime, App Notarization, and TCC permissions (Camera, Microphone, Screen Recording) become exponential nightmares when you dynamically link libobs and load native plugins dynamically. If an audio unit fails to load or permissions are toggled off in System Settings mid-flight, how does the Rust core recover?
3. **The Windows Lie:** Your README advertises Windows x64 support, but `embed_macos.rs` and `Cargo.toml` explicitly isolate the capture pipeline to macOS. Rewriting native window embedding for Windows (Direct3D/HWND embedding into a WebView2 window) is a multi-month engineering sinkhole with severe swapchain composition bugs.
4. **GPLv2 Contamination:** Libobs is GPLv2. By statically or dynamically linking libobs directly in-process with your Rust backend, your entire distribution is strictly bound to GPLv2.

If you don't isolate the capture engine or solve storage crash-proofing immediately, you are building a Ferrari with cardboard brakes.

---

### Advisor 2: The First Principles Thinker
Let’s dismantle the problem to its physics. What is the fundamental value proposition?
An educator needs to:
1. Capture video/audio sources deterministically without dropped frames or presentation timestamp (PTS) drift.
2. See what they are doing with near-zero latency.
3. Make simple cuts (trimming flubs/pauses) in seconds, not by re-encoding a 4K file for 25 minutes.

The previous HTML Canvas + MediaRecorder approach failed because browsers are designed for web browsing, not real-time deterministic broadcast mastering. Abandoning the canvas pipeline was 100% the correct call.

However, ask: **Does the capture engine need to be in-process libobs?**
- Why libobs? Because it solves multi-track synchronization, hardware encoders (NVENC, Apple Silicon VideoToolbox), and device capture across varied hardware.
- But embedding an `NSView` beneath or inside a Tauri webview window creates continuous layout sync and z-ordering bugs whenever modals, dropdowns, or tooltips overlap the stage.
- First principle: Decouple capture execution from presentation. Use fragmented MP4/MOV so that frames written to disk are finalized incrementally (moov atom at front or fragmented moof/mdat atoms). Even if the process dies, the file on disk is valid up to the last second. That alone removes 90% of user catastrophe.

---

### Advisor 3: The Expansionist
The dual-track strategy (Program feed + Raw Screen + Raw Camera + Multi-channel Audio) is a massive competitive moat. Most tools (Loom, Camtasia, QuickTime) either flatten everything into one baked stream or require a monstrous NLE timeline.

EduCast’s architecture enables two massive product frontiers:
1. **The Instant Stream-Copy Workflow:** 90% of educators only want to cut out pauses and the 10 seconds before they started talking. By recording an already composited program feed using standard keyframe cadence (GOP size = 1-2s), cuts can be exported via FFmpeg `-c copy` in 3 seconds flat. That is a 100x UX leap over cloud rendering.
2. **Interactive Pedagogical Formats:** Because you capture raw screen and raw camera alongside `blocks.json` (layout coordinates and annotations), you can export directly to an interactive Web/SCORM player where the *student* chooses to make the slides full-screen or spotlight the professor's face during complex explanations.

Production readiness should not mean scaling back ambition; it means hardening this multi-track ingest pipeline so it becomes the standard open-source platform for university lecture capture.

---

### Advisor 4: The Outsider
Looking at this repo with fresh eyes:
- You have **195 compiler warnings** in Rust.
- You have mock canvas errors in your test suites.
- You have 50 modified/untracked files sitting uncommitted in git.
- You have an unsigned build that triggers Gatekeeper scary warnings on macOS.
- You have an architecture document that promises Windows, but Windows capture is not implemented.

If I am a professor who downloads this app to record my Monday morning lecture:
- If I plug in my AirPods halfway through, does the audio track silently mute?
- If my laptop runs hot and throttles, does the recording crash or drop audio?
- If I close the laptop lid, do I lose my recording?

A product isn't "production-ready" when the architecture diagram looks elegant. It is production-ready when failure states are graceful, device plug/unplug events are handled without app restarts, and the installer is signed and notarized with zero friction.

---

### Advisor 5: The Executor
Here is the operational reality. The transition from browser canvas to libobs was necessary to fix the PTS drift and 720p limits, but the implementation is currently in an unstable transitional state.

To get this production-ready, you must execute a strict, sequenced roadmap:

1. **Resolve Working Tree & Warnings (Day 1-2):**
   - Commit or branch the Phase 0/1 rewrite cleanly.
   - Clean up the 195 Rust warnings in `embed_macos.rs` and `obs/` (replace deprecated `cocoa` calls with `objc2` or clean types).
2. **File Container Fault Tolerance (Day 3-5):**
   - Switch capture output container to fragmented MP4 (`fmp4`) or MKV, or flush moov atoms periodically. Never record straight into standard unfragmented MP4 where an unexpected exit corrupts the container.
3. **Device Lifecycle & Permission Matrix (Week 2):**
   - Implement robust fallback when camera/mic is unplugged mid-recording.
   - Build a reliable pre-flight check for macOS permissions (Screen Recording, Camera, Microphone) before the educator hits record.
4. **Export Engine Hardening (Week 3):**
   - Validate that stream-copy (`-c copy`) cuts handle non-keyframe cutpoints gracefully (or re-encode only cut boundaries via smart-render/keyframe-accurate trim).
5. **CI/CD, Signing, and Notarization (Week 4):**
   - Set up GitHub Actions with Apple Developer ID certificate and `xcrun notarytool` notarization. Without this, no non-technical professor can run the software.

---

## 3. Anonymized Peer Review

| Reviewer | Target Evaluated | Strongest Response & Why | Biggest Blind Spot Identified | Missed By All |
|---|---|---|---|---|
| **Reviewer 1** | Response A–E | **Response E (Executor)**: Gives concrete operational milestones instead of abstract debate. | **Response C (Expansionist)**: Prematurely hypes advanced interactive web features while the native core is still generating 195 compile warnings. | **OS Sleep/Wake & Power Assertions**: None of the advisors mentioned preventing macOS sleep (`IOPMAssertionCreateWithName`) while recording! |
| **Reviewer 2** | Response A–E | **Response B (First Principles)**: Nails the distinction between real-time broadcast capture vs webview presentation. | **Response A (Contrarian)**: Suggests abandoning in-process capture without recognizing how difficult IPC zero-copy shared memory is between separate processes. | **Microphone sample-rate drift**: USB mics running at 44.1kHz vs system at 48kHz causing subtle audio desync over 60 minutes. |
| **Reviewer 3** | Response A–E | **Response A (Contrarian)**: Exposes the huge legal/architectural liability of in-process GPLv2 libobs and the illusion of Windows readiness. | **Response D (Outsider)**: Focuses only on UI/UX edge cases and ignores the engineering debt of the native C bindings. | **Disk Space Exhaustion**: Multi-track 4K/1080p recording eats 15–30 GB/hr. App must monitor available disk space and alert before crashing. |
| **Reviewer 4** | Response A–E | **Response D (Outsider)**: Reminds the team of the customer reality (AirPods, Gatekeeper, crash recovery). | **Response B (First Principles)**: Over-simplifies the UI overlap problems between native NSView and Tauri HTML elements. | **Thermal Throttling**: Hardware encoder fallbacks when macOS VideoToolbox runs out of sessions or throttles. |
| **Reviewer 5** | Response A–E | **Response E (Executor)**: Prioritizes crash-resilient container formats (fmp4/MKV) and notarization. | **Response C (Expansionist)**: Distracts from immediate stability with LMS/SCORM expansion. | **Telemetry/Local Crash Logs**: Need a local privacy-respecting crash reporter to inspect native crashes. |

---

## 4. Chairman Synthesis & Council Verdict

### Where the Council Agrees
1. **The move away from Canvas / Web MediaRecorder was 100% correct and mandatory.** The web canvas pipeline had incurable mathematical flaws (clock drift, frame drops, memory leaks, 720p cap). Reverting to web capture is out of the question.
2. **Current implementation is NOT yet production-ready.** It is an alpha-stage technical spike with 195 Rust warnings, incomplete error boundaries around native C-FFI, no Windows implementation despite public documentation, and zero crash resilience if the process terminates abruptly.
3. **Crash resilience is the single highest existential requirement.** If an educator records for an hour and the file is unreadable due to a crash or power cutoff, the product has failed completely.

### Where the Council Clashes
- **In-Process libobs FFI vs Subprocess/Sidecar:** The Contrarian argued that in-process libobs FFI is dangerous and threatens stability, while First Principles and Executor noted that zero-copy preview and tight audio synchronization are far easier in-process than building a custom IPC shared-memory transport.
  - *Verdict:* Keep libobs in Rust/Tauri in-process for macOS now, but enforce strict Rust panic/catch boundaries, isolate all unsafe calls behind a protective safety facade, and use fragmented MP4/MKV so native crashes cannot destroy recorded files.
- **Windows Support Scope:** The documentation claims cross-platform, but the native preview and capture pipeline are macOS-only today.
  - *Verdict:* Stop claiming Windows support immediately for v0.2. Explicitly scope v0.2 to macOS (Apple Silicon & Intel) until the macOS pipeline is rock-solid.

### Blind Spots the Council Caught
1. **Power Management / Sleep Prevention:** During recording, the app MUST acquire an OS power assertion (`IOPMAssertionCreateWithName` on macOS) to prevent screen dimming and system sleep.
2. **Audio Resampling & Device Disconnects:** Educators frequently switch between built-in mic, AirPods, and external USB interfaces (often mismatched between 44.1 kHz and 48 kHz). The capture engine must dynamically resample and handle unexpected device teardowns without panic.
3. **Storage Exhaustion Guard:** Recording 3 simultaneous tracks (Program, Screen, Camera) can generate 20+ GB per lecture. The app must probe disk space continuously and gracefully stop recording before disk capacity hits 1 GB remaining.

---

## 5. The Recommendation: The 5-Pillar Production Roadmap

1. **Pillar 1: Container Durability (Zero-Loss Recording)**
   - Do NOT write directly to standard non-fragmented MP4. Write to fragmented MP4 (`fmp4`) or MKV with regular keyframe indexing. If the machine loses power, the file remains 100% recoverable up to the last 2 seconds.
2. **Pillar 2: Native Surface & Memory Hardening**
   - Clean up the 195 Rust compiler warnings.
   - Modernize macOS Cocoa bindings to modern crates (`objc2`).
   - Implement strict safe Rust wrappers around all `obs_sys` C function pointers.
3. **Pillar 3: Audio & Device Robustness**
   - Support device hot-plugging. If the designated mic is pulled, fall back automatically to the default system input with an explicit on-screen warning tally rather than silent audio failure.
   - Keep audio metering native and tied directly to the libobs audio volume meter callback.
4. **Pillar 4: Honesty in Product Scope**
   - Update README, release docs, and PRD to state: "v0.2.0 is macOS Studio Release (Apple Silicon & Intel)".
   - Mark Windows native capture as Phase 2 on the public roadmap.
5. **Pillar 5: Production Packaging & Notarization**
   - Configure signing certificates, hardened runtime entitlements (camera, mic, audio input), and automated Apple notarization in GitHub Actions.

---

## 6. The One Thing to Do First

> **Implement fragmented MP4 / MKV crash-resilient output in `src-tauri/src/obs/recording.rs` immediately.**  
> Before touching any more UI controls or adding secondary features, ensure that if the app is killed (`kill -9`) mid-recording, the output file on disk remains playable up to the last second. Everything else in an educator's workflow depends on this guarantee.
