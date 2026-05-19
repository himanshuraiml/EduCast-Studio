# EduCast Studio - Developer Task List (Master Checklist)

This document provides a highly granular, checklist-oriented task list for implementing EduCast Studio across all roadmap phases. Developers should use these checklists to track progress, ensure feature compliance with PRD v2.0, and verify all technical acceptance criteria and error states.

---

## Phase 1: MVP Development (Target: Q3 2025)

### Sprint 1: Project Scaffolding & Setup
* **Goal**: Establish the Tauri v2 repository with Rust backend and React frontend, alongside foundational IPC communication.

- [x] **1.1. Initialize Tauri v2 Project Workspace**
  - [x] Initialize Tauri v2 app using `npx create-tauri-app@latest` with React, TypeScript, and Vite configuration.
  - [x] Establish directory structure matching Section 21 of the PRD.
  - [x] Configure `src-tauri/Cargo.toml` with required dependencies and plugins (`tauri-plugin-fs`, `tauri-plugin-shell`, `tauri-plugin-store`, `tauri-plugin-opener`, `tauri-plugin-dialog`).
  - [x] Configure `src-tauri/tauri.conf.json` security settings: allow-list permissions, security scopes for local filesystem access, and sidecar definitions.
- [x] **1.2. Setup Frontend Core Architecture**
  - [x] Install package dependencies: React 19, TS 5.x, Tailwind CSS 3.x, Zustand 5.x, and Framer Motion 12.x.
  - [x] Configure `vite.config.ts` for optimized production/development builds under Tauri.
  - [x] Set up global CSS tokens in `src/index.css` supporting modern, premium dark/light mode aesthetics.
  - [x] Implement `src/services/ipc.ts` to wrap Tauri IPC `invoke` and event listeners.
- [x] **1.3. Setup CI/CD & Quality Gates**
  - [x] Create GitHub Actions workflow (`.github/workflows/ci.yml`) to run automated checks on every pull request.
  - [x] Integrate Rust code checking (`cargo clippy`, `cargo fmt`) and JavaScript/TypeScript checking (`eslint`, `tsc`, `npm run lint`).
  - [ ] Set up unit testing environments: Vitest for frontend and `cargo test` for Rust backend.

---

### Sprint 2: Core Media Capture & Live Preview
* **Goal**: Enable screen, webcam, and microphone capture with low-latency GPU-accelerated compositing.

- [x] **2.1. Implement Capture Manager (`src/services/capture.ts`)**
  - [x] Wrap MediaDevices API (`getUserMedia`) for camera and microphone selection.
  - [x] Wrap WebRTC API (`getDisplayMedia`) to handle desktop and individual window screen sharing.
  - [x] Develop fallback handling for device permissions, matching Section 5.1 Error States.
  - [ ] Implement native OS permission requests in Rust (`src-tauri/src/commands/permissions.rs`) via `tauri-plugin-opener` for Windows, macOS, and Linux system preference panels.
- [x] **2.2. Develop Scene Compositor Worker (`src/workers/compositor.ts`)**
  - [x] Build GPU-accelerated scene compositing using HTML5 Canvas in a Web Worker.
  - [x] Ensure rendering latency remains under 100 ms from source frame capture to canvas output.
  - [x] Manage resolution scales for 1080p outputs, maintaining 30 FPS minimum (60 FPS target).
- [x] **2.3. Build Live Preview UI (`src/components/preview/PreviewCanvas.tsx`)**
  - [x] Embed Canvas compositor output into a React component with drag-and-resize bounding containers.
  - [x] Integrate a real-time VU audio level meter (green/yellow/red zones) using Web Audio API.
  - [x] Add an active FPS counter badge (amber indicator for FPS < 30, red for FPS < 15).
  - [x] **Error Handling**: Detect and handle GPU canvas context loss, triggering automatic canvas reinitialization within 2 seconds.

---

### Sprint 3: Dynamic Layouts & State Management
* **Goal**: Allow users to switch between compositing layouts smoothly with hotkey triggers.

- [x] **3.1. Define Compositing Layouts (`src/compositing/layouts.ts`)**
  - [x] Code configuration for 5 layouts:
    - [x] **Layout 1: Picture-in-Picture (PiP)** — Webcam (bottom-right) overlaying fullscreen slides.
    - [x] **Layout 2: Side-by-Side** — 50/50 split between webcam and slides.
    - [x] **Layout 3: Spotlight Mode** — Webcam enlarged (70% center), slides thumbnail.
    - [x] **Layout 4: Slides Focus** — Fullscreen slides; webcam minimized to bottom thumbnail.
    - [x] **Layout 5: Webcam Only** — Fullscreen webcam; slides hidden.
- [x] **3.2. Implement Layout Switcher UI & Logic**
  - [x] Design icon-based Layout Switcher panel (`src/components/layout/LayoutSwitcher.tsx`).
  - [x] Integrate Zustand store `useLayout` hooks to manage current state.
  - [x] Implement layout change transitions (< 300 ms crossfade/slide animations) using Framer Motion.
- [x] **3.3. Establish Keyboard Shortcuts & Storage Persistence**
  - [x] Program hotkey listeners matching Section 10 (`1–5` for layouts, `Space` for record, `M` for chapter, `T` for teleprompter, `Ctrl+Shift+M` for mirror).
  - [x] Persist selected layout to disk via `tauri-plugin-store` (Zustand persist middleware) to restore user preference on startup.
  - [ ] Implement OS-level shortcut conflict detection showing an in-app warning banner.

---

### Sprint 4: Recording Pipeline & Auto-Save
* **Goal**: Establish stable local-first recording and robust session crash recovery.

- [x] **4.1. Setup Recording Engine (`src/services/recording.ts`)**
  - [x] Implement recording capture via `MediaRecorder` API taking WebGL Canvas + Web Audio API streams.
  - [x] Buffer raw stream data into local memory chunks.
  - [x] Create recording control states: Idle, Recording, Paused.
  - [x] Implement pause/resume UI visual indicators and a standard pulsing recording dot with elapsed timer (HH:MM:SS).
- [x] **4.2. Write Auto-Save Crash Recovery Pipeline**
  - [x] Code background worker to automatically write temporary recording chunks to OS temp directories every 60 seconds.
  - [ ] Store session metadata (layout, active track, chapter markers) inside IndexedDB (via Dexie.js).
  - [x] **Crash Recovery**: Develop frontend listener for `crash://autosave` Tauri events.
- [x] **4.3. Implement Rust-based Recording Commands (`src-tauri/src/commands/recording.rs`)**
  - [x] Map IPC controls: `start_recording`, `stop_recording`, `pause_recording`, `resume_recording`, `save_recording_chunk`.
  - [x] Set up secure directory pathways using `tauri-plugin-fs` scoped environments.

---

### Sprint 5: Offline AI Captions & Teleprompter
* **Goal**: Integrate Whisper.cpp sidecar for on-device live captions and build the teleprompter overlay.

- [x] **5.1. Whisper.cpp Rust Sidecar Integration**
  - [x] Bundle pre-compiled Whisper.cpp binaries under the `sidecars/whisper` folder (placeholder — binaries must be added manually).
  - [x] Configure `tauri-plugin-shell` sidecar permissions in capabilities.
  - [x] Write `src-tauri/src/commands/captions.rs` to control model downloading and initiate sidecar execution.
  - [x] Setup fallback to Web Speech API on WebView2 if Whisper sidecar is missing/failed.
- [x] **5.2. Create Live Caption Pipeline (`src/captions/`)**
  - [x] Implement audio stream capture and redirection into the Whisper.cpp process.
  - [x] Capture text stream outputs via secure Tauri events.
  - [x] Program speaker pause detection breaking lines at pauses > 800 ms.
- [x] **5.3. Build Teleprompter Overlay (`src/components/teleprompter/Teleprompter.tsx`)**
  - [x] Design non-intrusive teleprompter overlay (covers < 40% of canvas space).
  - [x] Implement adjustable sliders for: scroll speed (1-10 levels), text opacity (10%-90%), and font sizes (14pt-48pt).
  - [x] Add mirror mode layout using keyboard hotkey `Ctrl + Shift + M`.

---

### Sprint 6: Slide Detection & Chapter Markers
* **Goal**: Automate timestamping for presentation transitions and establish manual chapter timelines.

- [x] **6.1. Build Chapter Markers & Timeline UI**
  - [x] Create manual chapter hotkey trigger (`M`) placing timestamps.
  - [x] Build horizontal Timeline scrubber (`src/components/timeline/Timeline.tsx`) with visual draggable thumbnail chips.
  - [x] Support basic timeline operations: add, delete, rename, and undo.
- [x] **6.2. Implement Slide Auto-Detection Web Worker (`src/workers/slideDetect.worker.ts`)**
  - [x] Setup image processing pipeline in a Web Worker thread to isolate CPU load.
  - [x] Process incoming desktop stream screenshots at 2 fps.
  - [x] Develop pixel difference algorithm comparing sequential frames.
  - [x] Expose threshold sensitivity configuration sliders.
- [x] **6.3. Export Formats Builder (`src/export/`)**
  - [x] Write serializing functions generating:
    - [x] Standard YouTube chapters format.
    - [x] WebVTT (`.vtt`) files.
    - [x] Coursera metadata JSON format.

---

### Sprint 7: Export Pipeline & Post-Processing
* **Goal**: Enable FFmpeg media rendering, custom branding overlays, and final packaging.

- [x] **7.1. FFmpeg Rust Sidecar Setup (`src-tauri/src/commands/export.rs`)**
  - [x] Bundle per-platform FFmpeg binaries under `sidecars/ffmpeg` (placeholder — binaries must be added manually).
  - [x] Implement Tauri `start_export` command. Set up sidecar stdout readers parsing process benchmarks.
  - [x] Emit Tauri events: `export://progress`, `export://complete`, and `export://error`.
  - [x] Build front-end modal with cancel capability interacting directly with the active subprocess.
- [x] **7.2. Implement Branding Overlays (`src/components/branding/`)**
  - [x] Support custom watermark image uploads (PNG/SVG) selectable across 5 canvas placement anchors.
  - [x] Build customizable lower-thirds text overlays with rich preset styles.
  - [ ] Code clip stitching features allowing introductory and concluding video insertions.
- [x] **7.3. Integrate Audio Enhancements**
  - [x] Implement noise suppression and acoustic echo cancellation via Web Audio API (`getUserMedia` constraints).
  - [x] Build adjustable gain controls via device selection.

---

### Sprint 8: QA, Testing, & Final Polish
* **Goal**: Run multi-platform tests, verify security layers, ensure WCAG accessibility, and finalize releases.

- [x] **8.1. End-to-End & Integration Testing**
  - [x] Set up `tauri-driver` with WebdriverIO (`wdio.conf.ts`, `npm run test:e2e`) checking core recording flows and layout alterations — 4 spec files covering recording start/pause/resume/stop, all 5 layout hotkeys + persistence, captions toggle + teleprompter, and export modal. Requires `cargo install tauri-driver` + `npm run tauri build` before running.
  - [x] Implement frontend unit tests (Vitest + React Testing Library) — 53 tests across 8 files covering export utils, SCORM engine, Zustand stores, LayoutSwitcher, Timeline components.
  - [x] Implement Rust backend tests (`cargo test`) for recording, export, and captions commands.
  - [x] Configure `vitest.config.ts` with jsdom, coverage thresholds (80% lines/functions), and `tsconfig.test.json`.
- [x] **8.2. Accessibility (A11y) Audit**
  - [x] Verify full keyboard navigability (all interactive elements focusable via `Tab`).
  - [x] Add explicit `aria-label` fields and verify screen-reader support.
  - [x] Respect `prefers-reduced-motion` settings in CSS.
  - [x] Full keyboard navigability (all interactive elements have focus-visible styles).
- [x] **8.3. Telemetry, Licensing, & Build Verification**
  - [x] Build an explicit opt-in telemetry banner on startup (`src/components/telemetry/TelemetryBanner.tsx`) — shown on first launch, persists consent to tauri-plugin-store.
  - [x] Write integration logic reporting anonymized diagnostic logs via lightweight PostHog capture and Sentry error reporter (`src/services/telemetry.ts`) — no-op when telemetry is denied or env vars unset.
  - [x] Build **About → Open Source Licenses** page (`src/components/about/AboutPage.tsx`) listing 20 MIT/Apache-2.0/LGPL libraries with links.

---

## Phase 2: Advanced Media & SCORM (Target: Q4 2025) ✅ COMPLETE

- [x] **2.1. SCORM Packaging Engine**
  - [x] Code automated generation of compliant `imsmanifest.xml` files for both SCORM 1.2 and 2004.
  - [x] Wrap standard SCORM 1.2 and SCORM 2004 APIs (`cmi.core.lesson_status` and `cmi.completion_status`) tracking student completion.
  - [x] Generate SCO player HTML with progress tracking and session time reporting.
- [x] **2.2. Multi-Language Whisper & Models Management**
  - [x] Allow downloading and managing multilingual Whisper models (tiny.en, base, small) with progress indicators.
  - [x] Rust-side download with streaming progress events (`model://progress`, `model://downloaded`).
  - [x] Frontend `ModelManager` component with download/remove controls.
- [x] **2.3. Multi-Camera Source Routing**
  - [x] Expand compositor to display, mix, and synchronize multiple simultaneous webcam feeds (`src/services/multiCamera.ts`).
  - [x] Dynamic grid layout for any number of camera sources.
- [x] **2.4. Smart Zoom & Pan**
  - [x] Implement skin-tone heuristic face detection in a Web Worker (`src/workers/smartZoom.worker.ts`).
  - [x] Smooth animated crop interpolation to keep presenter centered.
- [x] **2.5. Auto-Updater Setup**
  - [x] Integrated `tauri-plugin-updater` into Cargo.toml and Tauri builder.
  - [x] Frontend `src/services/updater.ts` wrapper for checking and installing updates.

---

## Phase 3: AI Learning Tools & LMS Integrations (Target: Q1-Q2 2026)

- [ ] **3.1. AI-Powered Lecture Summarization**
  - [ ] Feed local transcript documents to local LLM or API pipelines outputting bulleted study guides.
- [ ] **3.2. Automatic Quiz Generation**
  - [ ] Parse transcript files generating interactive multiple-choice question sets.
- [ ] **3.3. Direct LMS API integrations**
  - [ ] Securely link Canvas, Moodle, and Blackboard developer keys to publish mp4s/chapters instantly inside courses.

---

## Phase 4: Next-Gen Presenter Tools (Target: Q3-Q4 2026)

- [ ] **4.1. Virtual Presenter Avatars**
  - [ ] Animate customizable digital avatars using voice transcripts, replacing raw webcams.
- [ ] **4.2. AI Eye-Contact Correction**
  - [ ] Apply real-time face mesh post-processing to adjust eye pupils toward camera lenses.
- [ ] **4.3. Real-Time Translation Subtitles**
  - [ ] Automatically translate transcription pipelines on-device into 10 target international languages.
