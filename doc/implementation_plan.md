# EduCast Studio - Phased Implementation Plan

## Overview
This implementation plan breaks down the development of EduCast Studio (Tauri v2 + Rust + React) based on the PRD v2.0. The focus is heavily on the Phase 1 MVP, structured into actionable technical sprints, followed by high-level objectives for subsequent phases.

## Phase 1: MVP Development (Target: Q3 2025)

### Sprint 1: Project Setup & Architecture Skeleton
* **Goal**: Establish the Tauri v2 repository with Rust backend and React frontend, alongside foundational IPC communication.
* **Tasks**:
  * Initialize Tauri v2 project with React, TypeScript, and Vite.
  * Configure `tauri.conf.json` with required permissions (camera, microphone, file system).
  * Set up Tailwind CSS and Zustand for state management.
  * Establish folder structure (Rust `commands/`, `events/`; React `components/`, `services/`, `workers/`).
  * Implement basic Tauri IPC wrappers in frontend (`ipc.ts`).
  * Setup CI/CD pipeline (GitHub Actions) for cross-platform builds, unit testing, and linting.

### Sprint 2: Core Media Capture & Live Preview
* **Goal**: Enable screen, webcam, and microphone capture with low-latency GPU-accelerated compositing.
* **Tasks**:
  * Implement `CaptureManager` using WebRTC (`getDisplayMedia`) and MediaDevices (`getUserMedia`).
  * Build the WebGL/Canvas-based `SceneCompositor` worker thread.
  * Create the Live Preview UI component ensuring < 100ms latency.
  * Implement Audio level meters using Web Audio API.
  * Setup fallback for missing OS-level permissions with `tauri-plugin-opener`.

### Sprint 3: Dynamic Layouts & State Management
* **Goal**: Allow users to switch between compositing layouts smoothly.
* **Tasks**:
  * Define 5 core layouts (Picture-in-Picture, Side-by-Side, Spotlight Mode, Slides Focus, Webcam Only).
  * Implement state management for active layout.
  * Build animated transitions (< 300ms crossfade) between layouts.
  * Bind keyboard shortcuts (Tab → 1-5) and allow remapping via `tauri-plugin-store`.

### Sprint 4: Recording Pipeline & Auto-Save
* **Goal**: Establish stable recording and crash recovery mechanisms.
* **Tasks**:
  * Implement `MediaRecorder` logic for capturing the composite stream into WebM chunks.
  * Setup Rust file system side (`tauri-plugin-fs`) for securely writing temporary chunks.
  * Develop 60-second auto-save feature using IndexedDB and OS temp dir.
  * Create start/stop/pause/resume recording controls and UI indicators.

### Sprint 5: Offline AI Captions & Teleprompter
* **Goal**: Integrate Whisper.cpp for live captions and build the teleprompter overlay.
* **Tasks**:
  * Embed Whisper.cpp as a Rust sidecar.
  * Implement frontend logic to stream audio to the Whisper sidecar and receive live captions via Tauri events.
  * Build Windows Web Speech API fallback for WebView2.
  * Develop the Teleprompter UI component (scroll speed, opacity, font size, smart pause, mirror mode).

### Sprint 6: Slide Detection & Chapter Markers
* **Goal**: Automate timestamping for presentations and manual chaptering.
* **Tasks**:
  * Build manual chapter marker UI and hotkey (M) support.
  * Integrate OpenCV.js in a Web Worker for slide auto-detection (SSIM + pixel diff algorithm).
  * Implement the Chapter Timeline scrubber UI with drag-to-reorder functionality.
  * Enable JSON, VTT, and YouTube chapter export formats.

### Sprint 7: Export Pipeline & Post-Processing
* **Goal**: Enable MP4 exporting, formatting, and branding features.
* **Tasks**:
  * Embed FFmpeg as a Rust sidecar (`ffmpeg-sidecar`).
  * Implement `start_export` Tauri command handling MP4/MKV generation and progress tracking events.
  * Build branding overlays (watermark uploads, lower thirds).
  * Add audio enhancements (noise suppression via AudioWorklet, echo cancellation).

### Sprint 8: QA, Testing, & Polish
* **Goal**: Meet performance, security, and accessibility requirements.
* **Tasks**:
  * Conduct E2E testing (WebdriverIO + `tauri-driver`) and cross-platform checks (Windows, macOS, Ubuntu).
  * Perform accessibility audit to meet WCAG 2.1 AA targets.
  * Validate performance targets (CPU usage < 30%, memory < 500MB, export < 0.5x real-time).
  * Setup Sentry crash reporting and PostHog analytics (opt-in).
  * Finalize licensing compliance UI (Open Source Licenses).

---

## Phase 2: Advanced Media & SCORM (Target: Q4 2025)
* **Objective**: Broaden compatibility and enhance media controls.
* **Key Deliverables**:
  * Multi-language support for Whisper.cpp models.
  * Multi-camera support and source selection.
  * AI-driven camera framing (smart zoom/pan).
  * SCORM (1.2 and 2004) export packaging for LMS integration.
  * Automatic app updates via `tauri-plugin-updater`.

## Phase 3: AI Learning Tools & LMS Integrations (Target: Q1-Q2 2026)
* **Objective**: Automate educational asset creation and publishing.
* **Key Deliverables**:
  * AI-powered lecture summarization.
  * Automatic quiz generation based on the recorded transcript.
  * Direct LMS publishing via APIs (Canvas, Moodle).

## Phase 4: Next-Gen Presenter Tools (Target: Q3-Q4 2026)
* **Objective**: Introduce cutting-edge AI manipulations for content creators.
* **Key Deliverables**:
  * Virtual presenter avatars.
  * AI eye-contact correction.
  * Real-time translation subtitles supporting up to 10 languages.
