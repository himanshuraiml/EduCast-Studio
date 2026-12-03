# EduCast Studio
## Product Requirements Document

| Field | Value |
|---|---|
| Version | v2.0 |
| Status | Draft — Under Review |
| Date | June 2025 |
| Owner | Product Team |
| Tech Stack | Tauri v2 + Rust + React |
| Classification | Confidential — Internal Use Only |

> **Note:** This document defines the full product, technical, and quality requirements for EduCast Studio MVP and beyond. All stakeholders should review Sections 5, 6, 13, and 14 before sign-off.

---

## 1. Executive Summary

EduCast Studio is a browser-based desktop application (Tauri v2-powered) that enables educators, trainers, researchers, and content creators to produce professional-quality Coursera/Udemy-style educational videos with integrated recording, live compositing, AI-assisted production workflows, and real-time previewing.

The platform eliminates the need for external video editing software by combining the following capabilities into a single unified workflow:

- Screen recording & webcam capture
- Slide synchronization & auto-detection
- AI transcription & live captions (Whisper.cpp — offline, on-device)
- Teleprompter support
- Multi-layout live compositing
- Chapter tagging & export
- LMS-ready export (Coursera, Udemy, Moodle, Canvas, SCORM)

> *"The OBS Studio for professional educational content creation."*

---

## 2. Goals

### 2.1 Primary Goals

- Enable creators to produce LMS-ready lecture videos without post-production
- Provide live compositing comparable to OBS + Loom + Coursera Studio
- Generate semi-automated metadata: captions, chapters, slide timestamps
- Support low-latency (<100 ms) preview and stable 2+ hour recording sessions

### 2.2 Business Goals

- Compete with lightweight educational production tools
- Serve universities, edtech companies, professors, and online instructors
- Achieve export compatibility with Coursera, Udemy, Moodle, Canvas LMS, YouTube, and SCORM 1.2 / 2004

---

## 3. Target Users

| User Group | Role Examples | Primary Need |
|---|---|---|
| Educators | University professors, TAs, assistant professors | Record polished lectures quickly |
| Content Creators | EdTech instructors, coding trainers, tech educators | Professional video with minimal editing |
| Enterprise Trainers | Corporate L&D teams, internal knowledge-sharing teams | LMS-compatible training content at scale |

---

## 4. Problem → Feature Mapping

Each identified user problem maps directly to a specific product feature to ensure all development effort resolves a validated pain point.

| User Problem | Current Pain | Resolving Feature | Section |
|---|---|---|---|
| Recording lectures requires multiple tools | OBS + PPT + editor + caption tools | Unified recording pipeline (screen + webcam + audio) | 5.1, 6.2 |
| Difficult live layout management | Manual scene switching between tools | Dynamic Layout Switcher with hotkeys | 5.2 |
| Editing timestamps manually | Hours of post-production scrubbing | Slide Auto-Detection + Chapter Markers | 5.3, 5.4 |
| Captions require post-processing | Expensive third-party caption services | Whisper.cpp offline AI captions (on-device, no internet) | 5.6 |
| Maintaining eye contact while reading scripts | Awkward delivery, requires re-takes | Teleprompter Overlay with smart scroll | 5.5 |
| Slide transition alignment | Manual frame-by-frame editing | Automatic slide change detection & chapter insertion | 5.3 |
| Poor audio quality in recordings | Background noise, echo issues | Audio Enhancement (noise suppression, echo cancel) | 6.1 |
| No branding consistency | Manual watermark insertion in editor | Branding overlays (watermark, lower thirds) | 6.3 |

---

## 5. Core Features

### 5.1 Live Preview Panel

Provides a real-time composite preview of all sources before and during recording, ensuring creators can verify layout, captions, and overlays without starting a recording.

#### Functionalities
- Display webcam + screen capture + overlays in real time
- Reflect layout changes instantly with no re-render delay
- Show live captions and teleprompter overlay
- Frame-safe preview area with audio level meters

#### Acceptance Criteria

| Criterion | Target / Pass Condition |
|---|---|
| Preview latency | < 100 ms from source input to canvas render |
| Frame rate | Sustained 30 FPS minimum; 60 FPS target on modern hardware |
| Layout switch reflection | Preview updates within 300 ms of layout change |
| Audio meter accuracy | ± 1 dB of actual mic input level |
| Caption display | Captions appear within 500 ms of spoken word |

#### Technical Requirements
- Render via HTML5 Canvas / WebGL inside Tauri native WebView
- Worker thread compositing to avoid blocking the main thread
- GPU acceleration via OS-native WebView (WebKit / WebView2 / WebKitGTK)

#### Error States

| Error Condition | User-Facing Message | Recovery Action |
|---|---|---|
| Webcam permission denied | "Camera access is blocked. Please allow camera access in System Settings." | Open OS permission settings via `tauri-plugin-opener` |
| Screen capture permission denied | "Screen recording permission required. Grant access in Privacy & Security." | Open OS permission settings via `tauri-plugin-opener` |
| Preview drops below 15 FPS | Yellow warning badge: "Performance degraded — consider closing background apps." | Auto-reduce preview resolution to 720p |
| Canvas context lost (GPU crash) | "Preview temporarily unavailable. Reconnecting..." | Auto-reinitialize canvas after 2 s |

---

### 5.2 Dynamic Layout Switcher

Allows creators to switch between compositing layouts during a live recording session using keyboard shortcuts, with smooth animated transitions.

#### Supported Layouts

| Layout Name | Description | Hotkey |
|---|---|---|
| Picture-in-Picture (PiP) | Webcam overlay (bottom-right) over full-screen slides/screen | Tab → 1 |
| Side-by-Side | Webcam and slides at equal 50/50 split | Tab → 2 |
| Spotlight Mode | Webcam enlarged (70%) during verbal explanations | Tab → 3 |
| Slides Focus | Slides fullscreen; webcam minimized to thumbnail | Tab → 4 |
| Webcam Only | Full-screen webcam; slides hidden | Tab → 5 |

#### Acceptance Criteria

| Criterion | Target / Pass Condition |
|---|---|
| Transition duration | < 300 ms animated crossfade between layouts |
| Dropped frames during switch | Zero dropped frames in recorded output |
| Hotkey reliability | 100% of hotkey presses register within 50 ms |
| Layout persistence | Selected layout saved to `tauri-plugin-store` and restored on resume |
| Recording continuity | Layout switch does not interrupt recording pipeline |

#### Error States

| Error Condition | User-Facing Message | Recovery Action |
|---|---|---|
| Layout switch fails mid-recording | "Layout change failed. Reverting to previous layout." | Auto-revert; error emitted via Tauri event to Sentry |
| Hotkey conflict with OS | In-app warning at setup: "Shortcut conflicts with system shortcut." | Prompt user to re-map via Settings → Keyboard Shortcuts |

---

### 5.3 Slide Auto-Detection

Automatically detects slide transitions during screen share by comparing sequential canvas frames, then generates chapter timestamps without any manual input.

#### Detection Mechanism
- Capture screen frames at configurable interval (default: 2 fps via Worker Thread)
- Compare sequential frames using pixel difference threshold AND Structural Similarity Index (SSIM)
- Trigger chapter marker when combined change score exceeds adjustable sensitivity threshold

#### Output
- Slide timeline with thumbnails
- Auto-named chapter markers (e.g., "Slide 3 — 00:08:14")
- Exportable in JSON, VTT, YouTube chapters, and Coursera metadata formats

#### Acceptance Criteria

| Criterion | Target / Pass Condition |
|---|---|
| Detection accuracy | ≥ 95% true positive rate on slide changes; < 5% false positives |
| Detection latency | Slide change detected and chapter marker created within 500 ms |
| Worker thread isolation | Detection processing must not cause main-thread jank > 16 ms |
| Sensitivity adjustment | User can set threshold via slider; changes apply without restart |
| Manual override | User can delete, rename, or reposition any auto-generated chapter |

#### Error States

| Error Condition | User-Facing Message | Recovery Action |
|---|---|---|
| Worker thread crash | "Slide detection paused. Restart detection?" | Restart button spawns new worker |
| OpenCV.js fails to load | "Slide auto-detection unavailable. Manual chapters still work." | Graceful fallback to manual-only mode |

---

### 5.4 Chapter Markers

Enable manual and auto-generated timestamp tagging during recording, with full rename and export support.

#### Acceptance Criteria

| Criterion | Target / Pass Condition |
|---|---|
| Manual marker accuracy | Marker timestamp must be within ±1 frame of keypress time |
| Rename latency | Chapter rename reflects in timeline within 100 ms |
| Export completeness | All export formats (JSON, VTT, YouTube, Coursera) contain all chapters |
| Minimum chapters | At least 1 chapter must exist before export is allowed |
| Undo support | Ctrl+Z undoes last chapter add or delete |

#### Export Format Example

```json
[
  { "title": "Introduction", "timestamp": "00:00:00" },
  { "title": "Neural Networks", "timestamp": "00:08:14" }
]
```

#### Error States

| Error Condition | User-Facing Message | Recovery Action |
|---|---|---|
| Export with zero chapters | "Add at least one chapter before exporting." | Export button disabled until ≥ 1 chapter exists |
| Duplicate chapter name on export | "Two chapters share the same name. Rename before export?" | User prompted to resolve before continuing |

---

### 5.5 Teleprompter Overlay

Displays a scrolling script overlay on the webcam preview to improve delivery quality and reduce re-takes.

#### Acceptance Criteria

| Criterion | Target / Pass Condition |
|---|---|
| Scroll speed range | 10 configurable speed levels (1 = very slow, 10 = fast) |
| Opacity range | Adjustable 10%–90% in 10% increments |
| Font size range | 14 pt – 48 pt, adjustable via slider |
| Smart pause | Scroll pauses automatically within 500 ms of silence detection |
| Mirror mode | Text renders mirrored when enabled; hotkey T toggles |
| Non-intrusive overlay | Webcam face must remain visible; overlay must not cover > 40% of webcam area |
| Toggle during recording | Teleprompter can be shown/hidden without interrupting recording |

#### Error States

| Error Condition | User-Facing Message | Recovery Action |
|---|---|---|
| No script loaded | Teleprompter panel shows: "Paste your script to begin." | Paste area always accessible |
| Scroll reaches end | Script loops from top; optional "End of script" banner displayed | User configurable loop/no-loop toggle |

---

### 5.6 AI-Generated Captions (Whisper.cpp — Offline)

Generates live subtitles during recording using a **Whisper.cpp Rust sidecar** running fully on-device. No internet connection required. Web Speech API is used as a fallback on Windows WebView2 only.

#### Acceptance Criteria

| Criterion | Target / Pass Condition |
|---|---|
| Caption latency | Captions appear within 500 ms of spoken word (Whisper.cpp tiny/base model) |
| Word error rate (WER) | < 10% WER in standard English with clear audio (Whisper base model) |
| Speaker pause handling | Caption line breaks correctly at pauses > 800 ms |
| Export accuracy | SRT and VTT timestamps align with video within ± 200 ms |
| Caption toggle | Captions can be shown/hidden in preview without affecting export |
| Correction capability | User can manually edit any caption line post-recording before export |
| Offline operation | Captions work with no internet connection on all 3 platforms |
| Model selection | User can choose Whisper model size (tiny / base / small) in Settings |

#### Error States

| Error Condition | User-Facing Message | Recovery Action |
|---|---|---|
| Whisper.cpp sidecar fails to start | "Caption engine unavailable. Check that the app is fully installed." | Button to re-download sidecar binary via `tauri-plugin-updater` |
| Mic permission denied | "Microphone access required for captions." | Link to OS permissions panel via `tauri-plugin-opener` |
| Whisper model not downloaded | "Caption model not found. Download now? (~150 MB)" | One-click model download with progress bar |
| Captions export fails | "Caption export failed. Your recording is safe." | Offer retry; show raw transcript in app |

---

## 6. Additional Features

| Feature Area | Capabilities |
|---|---|
| 6.1 Audio Enhancements | Noise suppression, echo cancellation, audio monitoring, mic gain control (+/- 20 dB) |
| 6.2 Recording Features | Pause/resume with visible indicator, auto-save crash recovery every 60 s, multi-track recording (separate audio/video tracks) |
| 6.3 Branding | Watermark upload (PNG, SVG), position selector (4 corners + center), intro/outro clip insertion, lower-thirds text overlay with style presets |
| 6.4 Export Options | MP4 (H.264), MKV, WebM (VP9), LMS-ready SCORM package (1.2 and 2004) — all encoded via FFmpeg Rust sidecar |

---

## 7. Technical Architecture

### 7.1 Platform & Runtime Requirements

| Target | Requirement |
|---|---|
| Operating Systems | Windows 10 (22H2+), macOS 12 Monterey+, Ubuntu 22.04 LTS |
| Desktop Runtime | Tauri v2 — uses OS native WebView (WebKit on macOS, WebView2 on Windows, WebKitGTK on Linux) |
| Rust Version | Rust 1.77+ stable toolchain via `rustup` |
| Node.js Version | 20 LTS (required for frontend build toolchain only) |
| Minimum RAM | 4 GB minimum; 8 GB recommended (16 GB for 4K compositing) — ~80% less than Electron baseline |
| Minimum CPU | Quad-core 2.5 GHz (Intel i5 8th gen / AMD Ryzen 5 3600 or equivalent) |
| GPU | Any GPU with WebGL 2.0 support; dedicated GPU recommended for 1080p+ at 60 FPS |
| Installer Size | 5–15 MB (vs ~300 MB Electron) due to OS-native WebView |
| Disk Space | 50 MB app install; 10 GB free recommended for recording cache |
| Display | 1280 × 720 minimum resolution; 1920 × 1080 recommended |

### 7.2 Frontend & Backend Stack

| Layer | Technology | Version Target |
|---|---|---|
| Desktop Runtime | Tauri | v2 (stable) |
| Backend Language | Rust | 1.77+ stable |
| UI Framework | React + TypeScript | React 18, TS 5.x |
| Styling | Tailwind CSS | 3.x |
| State Management | Zustand | 4.x |
| Animation | Framer Motion | 11.x |
| Tauri IPC Bridge | `tauri::command` macros + `@tauri-apps/api` | v2 |
| Build Tool | Vite | 5.x |

### 7.3 Media & AI Layer

| Component | Technology | Notes |
|---|---|---|
| Screen Capture | WebRTC (`getDisplayMedia`) | `tauri-plugin-screen-capture` handles OS permissions natively on all platforms |
| Webcam | MediaDevices API | `getUserMedia` with constraints; permission granted via Tauri allow-list |
| Recording | MediaRecorder API | WebM container during capture; re-muxed to MP4 via FFmpeg Rust sidecar on export |
| Rendering / Compositing | HTML5 Canvas + WebGL (Konva.js / PixiJS) | GPU-accelerated compositing in native WebView |
| Audio Processing | Web Audio API | Noise suppression via AudioWorklet; mic access via Tauri allow-list |
| Captions (Primary) | Whisper.cpp via Rust sidecar | Fully offline; avoids Web Speech API macOS WebKit limitations |
| Captions (Fallback) | Web Speech API | Windows WebView2 only; used if Whisper sidecar unavailable |
| Slide Detection | OpenCV.js in Worker Thread | SSIM + pixel diff algorithm; runs in WebView worker context |
| Video Encoding / Export | FFmpeg via Rust sidecar (`ffmpeg-sidecar` crate) | Spawned as Tauri sidecar; progress streamed to frontend via Tauri events |
| File System Access | Tauri fs plugin (`tauri-plugin-fs`) | Replaces Node.js `fs`; scoped to allowed directories via Tauri allow-list |
| Shell / Process | Tauri shell plugin (`tauri-plugin-shell`) | Spawns FFmpeg and Whisper.cpp sidecars safely |

### 7.4 Storage

| Type | Technology | Purpose |
|---|---|---|
| Local Metadata | IndexedDB (via Dexie.js) | Chapter markers, captions, session state — runs in WebView |
| Settings | `tauri-plugin-store` (JSON file, OS config dir) | Replaces `electron-store`; persists to OS-appropriate config directory |
| Recording Cache | Tauri fs plugin → OS temp dir | Raw capture chunks scoped via Tauri allow-list; auto-deleted after successful export |
| Assets | Tauri fs plugin → user-chosen dir | Watermarks, intro/outro clips; user selects directory via `tauri-plugin-dialog` |

### 7.5 IPC Interface Contract (Rust Backend ↔ Frontend)

All communication between the Tauri Rust backend and the React frontend uses typed **Tauri Commands** (frontend → backend, via `invoke()`) and **Tauri Events** (backend → frontend, via `emit()`).

| Channel Name | Direction | Payload | Description |
|---|---|---|---|
| `start_recording` (Command) | Frontend → Rust | `{ resolution, fps, sources[] }` | Initiates recording pipeline via `#[tauri::command]` |
| `stop_recording` (Command) | Frontend → Rust | `{ session_id }` | Stops recording; triggers auto-save to temp dir |
| `pause_recording` (Command) | Frontend → Rust | `{ session_id }` | Signals MediaRecorder pause from Rust side |
| `resume_recording` (Command) | Frontend → Rust | `{ session_id }` | Signals MediaRecorder resume |
| `start_export` (Command) | Frontend → Rust | `{ session_id, format, bitrate }` | Spawns FFmpeg sidecar via `tauri-plugin-shell` |
| `export://progress` (Event) | Rust → Frontend | `{ percent, eta }` | Emitted by Rust as FFmpeg stdout is parsed |
| `export://complete` (Event) | Rust → Frontend | `{ output_path }` | Emitted when FFmpeg exits with code 0 |
| `export://error` (Event) | Rust → Frontend | `{ code, message }` | Emitted when FFmpeg exits non-zero |
| `add_chapter` (Command) | Frontend → Rust | `{ timestamp, title }` | Saves chapter to `tauri-plugin-store` |
| `request_permission` (Command) | Frontend → Rust | `{ kind: "camera" \| "screen" \| "mic" }` | Invokes OS permission dialog via Tauri plugin |
| `crash://autosave` (Event) | Rust → Frontend | `{ recovery_path }` | Emitted on Rust panic recovery; frontend restores session |

---

## 8. System Architecture Flow

```
User Media Sources (Screen / Webcam / Mic)
  ↓
Capture Manager  [WebRTC + MediaDevices API inside WebView]
  ↓
Scene Compositor  [Canvas/WebGL Worker Thread]
  ↓
Live Preview Renderer  [<100 ms latency — native WebView render]
  ↓
Recording Pipeline  [MediaRecorder → chunks → tauri-plugin-fs → temp dir]
  ↓
Tauri IPC Bridge  [Tauri Commands + Events over secure IPC channel]
  ↓
Rust Backend  [tauri-plugin-shell spawns FFmpeg / Whisper.cpp sidecars]
  ↓
Auto-Save Buffer  [IndexedDB + tauri-plugin-fs scoped paths]
  ↓
Encoder  [FFmpeg sidecar process — progress piped back as Tauri Events]
  ↓
Export Manager  [MP4 / MKV / WebM / SCORM — written via tauri-plugin-fs]
```

---

## 9. UI/UX & Workspace Layout

### 9.1 Main Workspace Layout

```
┌─────────────────────────────────────────────────────────────────────┐
│  TOOLBAR: [Record] [Pause] [Stop]  Layout: [1][2][3][4][5]  [Export] │
├──────────────┬──────────────────────────────┬────────────────────────┤
│  SOURCES     │     LIVE PREVIEW CANVAS       │   TELEPROMPTER         │
│  Panel       │     (WebGL Composite)         │   Overlay              │
│  - Screen    │                               │   [Speed ▲▼]           │
│  - Webcam    │     [Audio Meter]  [FPS: 60]  │   [Opacity ▲▼]        │
│  - Mic       │     [● REC 00:14:37]          │   [Font ▲▼]           │
│              │                               │   [Mirror Toggle]      │
├──────────────┴──────────────────────────────┴────────────────────────┤
│  TIMELINE  │  CHAPTERS  │  CAPTIONS (Live — Whisper.cpp)             │
│  ──────────────────────────────────────────────────────────────────  │
│  [Slide 1: 0:00] [Slide 2: 2:14] [Slide 3: 8:14]  [+ Add Chapter]   │
└─────────────────────────────────────────────────────────────────────┘
```

### 9.2 UI Component Specifications

| Component | Specification |
|---|---|
| Recording status indicator | Red pulsing dot + elapsed timer (HH:MM:SS); turns grey when paused |
| Audio level meter | Real-time VU bar with green/yellow/red zones; clipping indicator at -0.5 dBFS |
| FPS counter | Live frame rate badge in preview corner; turns amber < 30 FPS, red < 15 FPS |
| Layout switcher buttons | Icon-based; active layout highlighted; tooltip shows hotkey |
| Chapter timeline | Horizontal scrubber with thumbnail chips per chapter; drag-to-reorder |
| Export progress modal | Progress bar + ETA + cancel button; driven by `export://progress` Tauri events |
| Whisper model badge | Shows active model size (tiny/base/small) + offline indicator in status bar |

---

## 10. Keyboard Shortcuts

> All shortcuts are fully remappable in **Settings → Keyboard Shortcuts**. Conflicts with OS-level shortcuts are detected at launch and flagged with an in-app warning.

| Action | Shortcut (Windows/Linux) | Shortcut (macOS) |
|---|---|---|
| Start Recording | Ctrl + R | ⌘ + R |
| Pause / Resume Recording | Ctrl + P | ⌘ + P |
| Stop Recording | Ctrl + Shift + S | ⌘ + Shift + S |
| Add Chapter Marker | M | M |
| Switch to Layout 1 (PiP) | Tab → 1 | Tab → 1 |
| Switch to Layout 2 (Side-by-Side) | Tab → 2 | Tab → 2 |
| Switch to Layout 3 (Spotlight) | Tab → 3 | Tab → 3 |
| Switch to Layout 4 (Slides Focus) | Tab → 4 | Tab → 4 |
| Switch to Layout 5 (Webcam Only) | Tab → 5 | Tab → 5 |
| Toggle Teleprompter | T | T |
| Teleprompter Speed Up | Shift + ↑ | Shift + ↑ |
| Teleprompter Speed Down | Shift + ↓ | Shift + ↓ |
| Toggle Captions Display | C | C |
| Mute / Unmute Microphone | Ctrl + M | ⌘ + M |
| Open Export Dialog | Ctrl + E | ⌘ + E |
| Undo Last Chapter Action | Ctrl + Z | ⌘ + Z |
| Toggle Mirror Mode (Teleprompter) | Ctrl + Shift + M | ⌘ + Shift + M |

---

## 11. Export Requirements

### 11.1 Video Export Profiles

| Profile | Resolution | Frame Rate | Bitrate | Target Platform |
|---|---|---|---|---|
| LMS Optimized | 1080p (1920×1080) | 30 FPS | 4–6 Mbps H.264 | Coursera, Udemy, Moodle, Canvas |
| YouTube Optimized | 1080p / 2K / 4K | 30 or 60 FPS | 8–45 Mbps H.264 | YouTube |
| High Quality Archival | 2K / 4K | 24 / 30 / 60 FPS | 20–80 Mbps H.264 | Local archive / master copy |
| Web Compressed | 720p | 30 FPS | 2–3 Mbps VP9 WebM | Web embedding |

### 11.2 SCORM Export Specification

| SCORM Attribute | Value |
|---|---|
| Supported Standards | SCORM 1.2 and SCORM 2004 (3rd Edition) |
| Package Format | ZIP containing `imsmanifest.xml` + video + VTT captions + chapter JSON |
| Completion Tracking | `cmi.core.lesson_status` (SCORM 1.2) / `cmi.completion_status` (SCORM 2004) |
| Compatible LMS | Moodle 4.x, Canvas LMS, Blackboard, TalentLMS, Cornerstone |
| Video Encoding inside SCORM | MP4 H.264, max 2 GB per package |

---

## 12. Performance Requirements

| Metric | Target | Measurement Method |
|---|---|---|
| Preview render latency | < 100 ms | Chrome DevTools frame timing in WebView |
| Layout switch transition | < 300 ms | Automated UI test with timing assertions |
| CPU usage (idle preview) | < 15% on target hardware | System monitor during 10 min idle preview session |
| CPU usage (active recording) | < 30% average | System monitor during 60 min recording session |
| Memory usage | < 500 MB RAM during 2 hr session | OS process monitor (vs ~1.5 GB Electron target) |
| Recording stability | Zero crashes in 2 hr session | 20 × 2 hr soak test runs |
| Export speed | ≤ 0.5× real-time (1 hr video exports in ≤ 30 min) | Timed export benchmark on min-spec hardware |
| Auto-save interval | Every 60 seconds | Unit test verifying IndexedDB write timing |
| Crash recovery time | Session restored within 10 s of relaunch | Kill-process recovery test |
| App startup time | < 2 s cold start | Timed launch benchmark on min-spec hardware |
| Installer size | < 20 MB | CI build artifact size check |

---

## 13. Accessibility (A11y)

> **Important:** Accessibility is a contractual requirement for many university and government education clients. Minimum compliance target is **WCAG 2.1 Level AA**.

| Requirement | Standard | Implementation Note |
|---|---|---|
| Keyboard navigability | WCAG 2.1 AA — 2.1.1 | All controls reachable via keyboard; no mouse-only interactions |
| Focus indicators | WCAG 2.1 AA — 2.4.7 | Visible focus ring on all interactive elements |
| Color contrast (text) | WCAG 2.1 AA — 1.4.3 | Minimum 4.5:1 ratio for normal text; 3:1 for large text |
| Non-color status indicators | WCAG 2.1 AA — 1.4.1 | Recording status uses icon + color (not color alone) |
| Screen reader support | WCAG 2.1 AA — 4.1.2 | All controls have `aria-label`; live regions for status updates |
| Caption file export | Section 508 / EN 301 549 | VTT export with proper cue formatting for AT compatibility |
| Reduced motion | WCAG 2.1 AA — 2.3.3 | Respect `prefers-reduced-motion`; disable layout transition animations |
| Text resize support | WCAG 2.1 AA — 1.4.4 | UI remains functional at 200% text scale |

---

## 14. Security & Privacy

| Requirement | Detail |
|---|---|
| Local-first processing | All recording, compositing, encoding, and transcription happen on-device via Rust backend; no data sent to external servers by default |
| No mandatory cloud upload | Export destinations are always user-chosen local directories via `tauri-plugin-dialog`; cloud upload requires explicit user opt-in |
| Permission-based device access | Camera, microphone, and screen capture permissions granted individually via Tauri allow-list; denied permissions show clear in-app guidance |
| Secure media storage | Temporary recording cache scoped via Tauri `fs` allow-list with OS temp dir; auto-deleted after successful export |
| GDPR readiness | No personal data collected without consent; `tauri-plugin-store` is local only; crash reports are opt-in and anonymized |
| Educational privacy compliance | Compatible with FERPA (US), GDPR (EU), and PDPA (Asia) due to fully local-first Rust backend |
| Tauri security model | `tauri.conf.json` allow-list enforced for all plugin capabilities; IPC over secure Tauri bridge (no `nodeIntegration`, no `contextIsolation` bypass) |
| Dependency audit | `npm audit` + `cargo audit` run on every CI build; high/critical CVEs block release |
| Sidecar integrity | FFmpeg and Whisper.cpp sidecars are code-signed and hash-verified on launch via Tauri sidecar integrity checks |

---

## 15. Telemetry & Analytics

> **Telemetry is strictly opt-in.** No data is collected without explicit user consent at first launch.

### 15.1 Crash Reporting

| Field | Value |
|---|---|
| Tool | Sentry (self-hosted or Sentry.io) — Rust + JavaScript SDKs |
| Captured events | Unhandled Rust panics, Tauri command errors, FFmpeg non-zero exits, renderer crashes |
| PII policy | File paths and usernames stripped before upload; anonymized session ID only |
| Opt-in method | First-launch consent dialog; configurable in Settings → Privacy |

### 15.2 Product Analytics

| Field | Value |
|---|---|
| Tool | PostHog (self-hosted) — opt-in only |
| Tracked events | `recording_started`, `recording_stopped`, `layout_switched`, `chapter_added`, `export_completed`, `export_failed`, `caption_toggled`, `whisper_model_selected` |
| Not tracked | Video content, script text, file names, personal metadata |
| KPI mapping | `recording_stopped` → session duration; `export_completed` → export success rate; `layout_switched` → layout preference heat map |

### 15.3 KPI Targets

| KPI | Target | Data Source |
|---|---|---|
| Recording success rate | > 98% | `recording_started` vs `recording_stopped` without error |
| Export failure rate | < 2% | `export_failed` / `export_completed` ratio |
| Average session duration | > 45 minutes | Median recording session length |
| Post-production reduction | 60% less editing vs baseline survey | User survey at 30-day mark |
| Crash-free sessions | > 99.5% | Sentry sessions without Rust panics or JS crashes |

---

## 16. Open Source Licensing Compliance

> ⚠️ **Legal Review Required:** FFmpeg is licensed under LGPL 2.1+ (or GPL 2+ depending on build flags). Using GPL-licensed codecs may restrict commercial distribution. Legal review is required before v1.0 release.

| Library | License | Commercial Use | Action Required |
|---|---|---|---|
| FFmpeg (sidecar binary) | LGPL 2.1+ / GPL 2+ | Conditional — depends on codec flags | Use LGPL build; avoid GPL-only codecs, or obtain commercial license |
| Whisper.cpp | MIT | Yes — permissive | No action required; include copyright notice |
| OpenCV.js | Apache 2.0 | Yes — permissive | No action required; include copyright notice |
| Konva.js / PixiJS | MIT | Yes — permissive | No action required; include copyright notice |
| Tauri v2 | MIT / Apache 2.0 | Yes — permissive | No action required; dual-licensed |
| React | MIT | Yes — permissive | No action required |
| Zustand | MIT | Yes — permissive | No action required |
| wavesurfer.js | BSD 3-Clause | Yes — permissive | No action required; include copyright notice |
| `tauri-plugin-store` | MIT / Apache 2.0 | Yes — permissive | No action required |
| `ffmpeg-sidecar` (Rust crate) | MIT | Yes — permissive | No action required; include copyright notice |
| `whisper-rs` (Rust crate) | MIT | Yes — permissive | No action required; include copyright notice |

All third-party licenses must be listed in an in-app **About → Open Source Licenses** screen and bundled in the installer package.

---

## 17. QA & Testing Strategy

### 17.1 Testing Levels

| Level | Tooling | Coverage Target | Scope |
|---|---|---|---|
| Unit Tests (Frontend) | Vitest + React Testing Library | > 80% coverage | Pure functions, state logic, Tauri `invoke()` wrappers |
| Unit Tests (Rust Backend) | `cargo test` | > 80% coverage | Tauri commands, sidecar spawn logic, file I/O, event emission |
| Integration Tests | Vitest + `@tauri-apps/api/mocks` | > 70% coverage | Recording pipeline, export pipeline, chapter logic |
| E2E Tests | WebdriverIO + `tauri-driver` | All critical paths | Start/stop recording, layout switch, export to MP4, chapter export |
| Performance Tests | Custom benchmark harness | All perf targets in §12 | CPU/memory during 2 hr recording soak test; startup time; installer size |
| Accessibility Tests | axe-core + manual screen reader | WCAG 2.1 AA | All UI panels, dialogs, and interactive controls |
| Cross-Platform Tests | CI matrix (Windows, macOS, Ubuntu) | All 3 OS targets | Full smoke test on each platform per release |

### 17.2 Definition of Done

A feature is considered done when **ALL** of the following are met:

1. All acceptance criteria in Section 5 pass for the feature
2. Frontend unit/integration tests written and passing at coverage target
3. Rust `cargo test` written for all `#[tauri::command]` handlers
4. E2E test written for the primary happy path via `tauri-driver`
5. Error states tested and UI messages verified
6. Accessibility audit passes (axe-core zero critical violations)
7. Tested on Windows, macOS, and Ubuntu CI
8. No high/critical Sentry errors in 48 hr staging soak test
9. Performance targets in Section 12 met on minimum-spec hardware

### 17.3 Regression & CI Pipeline

- All tests run on every pull request via GitHub Actions
- Release builds require passing CI on all 3 OS targets (Windows, macOS, Ubuntu)
- `npm audit` and `cargo audit` run on every build; high/critical CVEs block merge
- `cargo clippy` and `cargo fmt` enforced on all Rust code via CI
- Sentry source maps (JS) and debug symbols (Rust) uploaded on every release build
- Installer size checked in CI; builds > 20 MB trigger a review gate

---

## 18. MVP Scope

| Status | Feature |
|---|---|
| ✅ Included | Tauri v2 + Rust backend shell (replaces Electron) |
| ✅ Included | Live preview (WebGL compositing in native WebView, <100 ms) |
| ✅ Included | Webcam + screen recording (MediaRecorder, multi-track) |
| ✅ Included | Dynamic layout switching (5 layouts, hotkeys, smooth transitions) |
| ✅ Included | Teleprompter overlay (speed, opacity, font, mirror) |
| ✅ Included | Chapter markers (manual + slide auto-detection) |
| ✅ Included | Whisper.cpp offline captions (tiny/base model, SRT/VTT export) |
| ✅ Included | MP4 export (1080p, H.264, via FFmpeg Rust sidecar) |
| ✅ Included | Auto-save crash recovery (60 s interval via `tauri-plugin-fs`) |
| ✅ Included | Audio enhancements (noise suppression, echo cancel) |
| ✅ Included | Branding overlays (watermark, lower thirds) |
| ❌ Excluded | Cloud collaboration or multi-user sessions |
| ❌ Excluded | AI avatar presenter |
| ❌ Excluded | Auto video editing or smart cut |
| ❌ Excluded | LMS direct-publish API integration |
| ❌ Excluded | Multi-language Whisper models (Phase 2) |
| ❌ Excluded | Multi-camera support (Phase 2) |
| ❌ Excluded | Auto-update via `tauri-plugin-updater` (Phase 2) |

---

## 19. Product Roadmap

| Phase | Timeline | Key Deliverables |
|---|---|---|
| MVP (Phase 1) | Q3 2025 (Aug) | Tauri v2 shell + Rust backend, live preview, recording, 5 layouts, teleprompter, Whisper.cpp captions, chapter markers, MP4 export via FFmpeg sidecar, branding |
| Phase 2 | Q4 2025 (Nov) | Multi-language Whisper.cpp models, multi-camera support, AI camera framing, smart zoom/pan, SCORM export, auto-update via `tauri-plugin-updater` |
| Phase 3 | Q1–Q2 2026 | AI lecture summarization, auto quiz generation from transcript, direct LMS publishing API (Canvas, Moodle) |
| Phase 4 | Q3–Q4 2026 | Virtual presenter avatar, eye-contact correction AI, real-time translation subtitles (10 languages) |

---

## 20. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Web Speech API unavailable in macOS WebKit WebView | High | High | Primary caption engine replaced with Whisper.cpp Rust sidecar; Web Speech API used only as Windows WebView2 fallback |
| Rust learning curve for backend team | High | Medium | Limit Rust surface to Tauri commands + sidecar spawning; all business logic stays in TypeScript frontend; pair programming + Rust book study sprint |
| WebKitGTK on Linux — missing WebView2 features | Medium | Medium | E2E tests on Ubuntu CI; limit Linux-specific features; document known WebKitGTK gaps in release notes |
| WebGL compositing performance in native WebView | Low | High | Benchmark early on all 3 OS WebViews; fallback to Canvas 2D if WebGL performance regresses on any platform |
| Audio-video sync drift in long sessions | Medium | High | Hardware timestamp synchronization; drift detection every 30 s; automatic correction |
| FFmpeg GPL licensing conflict | Low | Critical | Use LGPL-compliant `ffmpeg-sidecar` build; avoid GPL-only codecs; legal review before commercial release |
| SSIM slide detection false positives | Medium | Low | Adjustable sensitivity; manual override always available; debounce on rapid changes |
| Tauri security vulnerabilities in Rust deps | Low | High | `cargo audit` on every CI build; weekly dependabot updates for `Cargo.toml`; Tauri allow-list enforced for all plugin capabilities |

---

## 21. Recommended Folder Structure

```
educast-studio/
├── src-tauri/                        # Rust backend (Tauri)
│   ├── src/
│   │   ├── main.rs                   # Tauri app entry point
│   │   ├── commands/                 # Tauri #[tauri::command] handlers
│   │   │   ├── recording.rs          # start/stop/pause/resume recording
│   │   │   ├── export.rs             # FFmpeg sidecar spawn + progress events
│   │   │   ├── captions.rs           # Whisper.cpp sidecar management
│   │   │   └── permissions.rs        # OS permission requests
│   │   ├── events/                   # Tauri event emitters (export progress, autosave)
│   │   └── utils/                    # File I/O helpers, path resolution
│   ├── Cargo.toml                    # Rust dependencies
│   └── tauri.conf.json               # Tauri config (allow-list, plugins, sidecars)
├── src/                              # React frontend (unchanged structure from Electron)
│   ├── components/                   # Shared UI components
│   │   ├── preview/                  # Live preview canvas component
│   │   ├── layout/                   # Layout switcher UI
│   │   ├── timeline/                 # Chapter & caption timeline
│   │   └── teleprompter/             # Teleprompter overlay component
│   ├── hooks/                        # React custom hooks (useRecording, useLayout, useCaptions)
│   ├── services/                     # Frontend business logic
│   │   ├── capture.ts                # MediaRecorder + WebRTC manager
│   │   ├── compositor.ts             # Canvas/WebGL compositing service
│   │   └── ipc.ts                    # Tauri invoke() + event listener wrappers
│   ├── workers/                      # Web Workers
│   │   ├── slideDetect.worker.ts     # OpenCV.js SSIM slide detection
│   │   └── audioProcess.worker.ts    # AudioWorklet noise suppression
│   ├── compositing/                  # Layout definitions & transition logic
│   ├── captions/                     # Caption display + SRT/VTT export
│   ├── teleprompter/                 # Scroll engine & voice-follow logic
│   ├── export/                       # SCORM packager, chapter JSON/VTT builders
│   └── utils/                        # Shared utilities (timestamps, IPC helpers)
├── sidecars/                         # Pre-built binaries shipped with the app
│   ├── ffmpeg                        # FFmpeg binary (LGPL build, per-platform)
│   └── whisper                       # Whisper.cpp binary (per-platform)
└── vite.config.ts                    # Vite build config for Tauri frontend
```

---

## 22. Approvals & Sign-Off

| Role | Name | Signature | Date |
|---|---|---|---|
| Product Manager | | | |
| Engineering Lead | | | |
| Design Lead | | | |
| QA Lead | | | |
| Legal / Compliance | | | |

---

*Document Version: 2.0 | Last Updated: June 2025 | Tech Stack: Tauri v2 + Rust + React | Status: Draft — Pending Review*
*© 2025 EduCast Studio. Internal use only.*


This prints a public key and saves the private key to ~/.tauri/educast.key.

Step 2 — Add to GitHub repo secrets (Settings → Secrets → Actions):

Secret name	Value
TAURI_SIGNING_PRIVATE_KEY	contents of ~/.tauri/educast.key
TAURI_SIGNING_PRIVATE_KEY_PASSWORD	password you chose (or blank)
Step 3 — Paste the public key into src-tauri/tauri.conf.json:


"updater": {
  "pubkey": "YOUR_PUBLIC_KEY_HERE",   ← paste here
  ...
}
Commit and push with the next version tag (v0.1.3). From that release onwards, users already running the app will get a pop-up prompt to install the update automatically.

