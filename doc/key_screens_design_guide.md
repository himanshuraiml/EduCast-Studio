# EduCast Studio - Key Screens Design Guide

This guide compiles the layout, structural, and aesthetic specifications for the key screens of **EduCast Studio**. It serves as a visual and functional blueprint for designing the user interface in tools like Google Slides, Figma, or Sketch.

---

## 🎨 Design System & Visual Aesthetic
To ensure the interface feels modern, sleek, and professional (comparable to top-tier developer/creator platforms), apply the following visual guidelines:
*   **Theme**: Dark-first, premium interface.
*   **Primary Background**: Rich dark charcoal/slate (`#0f172a` or `#0b0f19`) to keep the user's focus on the bright media canvas.
*   **Card/Panel Fills**: Semi-transparent slate (`#1e293b`) with subtle borders.
*   **Brand Color**: Indigo (`#6366f1` / dark: `#4f46e5`) for active states, recorders, and highlights.
*   **A11y Compliance**: Clear focus visible rings (`#6366f1`), text contrast ≥ 4.5:1, and icon + text dual indicators (never rely on color alone).

---

## 1. Screen 1: Main Workspace / Recording Studio (The Core Dashboard)
This is the unified workspace where the educator spends 90% of their time. It combines real-time WebGL canvas previewing, inputs, script teleprompter, and live timeline tagging.

### 📐 Grid & Layout Structure (1920 × 1080)
```
┌────────────────────────────────────────────────────────────────────────┐
│  TOP TOOLBAR (Height: 64px)                                            │
├───────────────┬───────────────────────────────┬────────────────────────┤
│  LEFT SIDEBAR │  CENTER PREVIEW CANVAS        │  RIGHT PANEL           │
│  (Width: 280) │  (Flexible / Aspect: 16:9)    │  (Width: 320)          │
│               │                               │                        │
│  • Sources    │  ┌─────────────────────────┐  │  • Teleprompter Script │
│  • Audio Mixer│  │                         │  │  • Speed, Opacity, Font│
│  • Perf Monitor│  │  [Pulse Dot] [Timer]    │  │  • Mirror Mode Toggle  │
│               │  │                         │  │                        │
│               │  └─────────────────────────┘  │                        │
├───────────────┴───────────────────────────────┴────────────────────────┤
│  BOTTOM TIMELINE & TRANSCRIPTS (Height: 320px)                         │
├───────────────────────────────┬────────────────────────────────────────┤
│  • Drag-and-drop Slide Markers│  • Real-time Captions (Whisper.cpp)    │
│  • Timeline Scrubber & Add M  │  • Manual Editing Interface            │
└───────────────────────────────┴────────────────────────────────────────┘
```

### 🧩 Layout Components & States

#### A. Top Toolbar (Global Controls)
*   **Recording Actions**:
    *   `[Record]` Button: Pulse transition from Red (`#ef4444`) to active pulsing circle when recording.
    *   `[Pause]` Button: Displayed only during recording.
    *   `[Stop]` Button: Greyed out in Idle, active during Recording.
*   **Status Indicators**:
    *   `Timer`: Elapsed recording duration (`HH:MM:SS`).
    *   `Audio Level Meter`: High-fidelity stereo bar (Green → Yellow → Red zones) with a clipping indicator at `-0.5 dBFS`.
*   **Layout Switcher Panel**:
    *   5 segmented buttons showing visual thumbnails of layouts:
        1.  **PiP (Picture-in-Picture)**: Fullscreen screen-share with a round/square webcam overlay in the bottom-right.
        2.  **Side-by-Side**: 50/50 vertical division between slides and webcam.
        3.  **Spotlight Mode**: Webcam takes up 70% of the screen center with a slides thumbnail minimized.
        4.  **Slides Focus**: Fullscreen slides with webcam disabled or as a mini thumbnail.
        5.  **Webcam Only**: Fullscreen webcam (used for personal introductions/conclusions).
*   **Export Action**: Indigo `[Export Video]` button at the top-right.

#### B. Left Sidebar: Input Sources & System Health
*   **Camera Source**: Dropdown selector with interactive permissions state indicator (Green Check/Red Blocked).
*   **Screen Share Selector**: Dynamic list of Active Screens and Open Application Windows.
*   **Microphone Input Selector**: Dropdown + adjustable gain slider (`+/- 20 dB`).
*   **Performance Monitoring Widget**:
    *   Live FPS badge (Cyan `#06b6d4` ≥ 30 FPS, Amber `< 30 FPS`, Red `< 15 FPS`).
    *   Live CPU/RAM consumption counters.

#### C. Center Canvas (GPU Scene Compositor)
*   **Frame**: Solid black 16:9 box containing WebGL composite rendering of your screen capture and web camera feeds.
*   **Visual Highlights**: Shows active drag-and-resize bounding anchors around the camera preview node inside the compositor.
*   **Layout Transitions**: Simulated in designs with a slight soft crossfade (`<300ms`).

#### D. Right Panel: Smart Teleprompter Overlay
*   **Script Load Box**: Rich-text area showing scrolling text scripts.
*   **Control Sliders**:
    *   *Scroll Speed Slider*: Configurable levels (1 to 10).
    *   *Opacity Slider*: Dark overlay tint (10% to 90%).
    *   *Font Size Controls*: Text scaling (`14pt` to `48pt`).
    *   *Mirror Mode Switch*: Horizontal flip toggle.
    *   *Voice-Follow (Smart Pause)*: Activates audio pitch monitoring to halt scrolling on speech gaps.

#### E. Bottom Area: Chapters Timeline & Caption Board
*   **Multi-track Timeline Scrubber**:
    *   *Track 1 (Slides)*: Grid showing captured slide change thumbnails, automatically placed via SSIM auto-detection.
    *   *Track 2 (Chapters)*: Custom chapter tags with renamable titles (e.g., `"Slide 1 - Intro"`) and interactive deletion buttons.
*   **Live Caption Console**:
    *   On-device transcript window (Whisper.cpp). Allows real-time corrections.
    *   Line-break indicator representing pauses `> 800 ms`.

---

## 2. Screen 2: Export & Post-Processing Modal (Overlay Dialogue)
Triggered upon clicking **[Export Video]**. It handles branding overlays, SCORM packaging, and encoding.

```
┌────────────────────────────────────────────────────────┐
│                   EXPORT LECTURE                       │
├───────────────────────────┬────────────────────────────┤
│  BRANDING & OVERLAYS      │  COMPRESS & ENCODE         │
│                           │                            │
│  • Watermark Upload       │  • Video Profile Selector  │
│    (Anchor: Top-L/R, C)   │    (LMS, YouTube, WebM)    │
│  • Lower-Thirds Preview   │  • SCORM package toggles   │
│    (Custom title, styles) │    (SCORM 1.2 vs 2004)     │
│  • Intro/Outro stitching  │  • Chapter metadata export │
│                           │    (YouTube, VTT, Coursera)│
├───────────────────────────┴────────────────────────────┤
│  [PROGRESS BAR - 64%]  ETA: 02:45 mins                 │
│  [=========================>          ]                │
│                                                        │
│  [Cancel Export]                      [Save Lecture]   │
└────────────────────────────────────────────────────────┘
```

### 🧩 Layout Components & States
*   **Branding & Styling Section (Left Column)**:
    *   *Watermark Drag-and-Drop*: Upload section for SVG/PNG files. Anchor select buttons (4 corners + center).
    *   *Lower-Thirds Builder*: Text input for "Presenter Name" and "Affiliation/Subject" with color theme presets.
*   **Encoding Profiles (Right Column)**:
    *   *Presets Selector*: Drops down to select `LMS Optimized (1080p, H.264)`, `YouTube Optimized (4K)`, or `Web Compressed (720p WebM)`.
    *   *SCORM Package Switch*: Toggle switch. When active, opens drop-down for `SCORM 1.2` or `SCORM 2004 (3rd Ed)`.
    *   *Metadata Exporters*: Checklist checkboxes for `.vtt` Captions, YouTube Chapters, or Coursera `.json`.
*   **Active Processing State**:
    *   Displays a linear progress loader bar matching the brand Indigo.
    *   Shows a real-time log box printing sidecar output benchmarks (e.g., `ffmpeg output: frame=1283 fps=60 q=-1.0 Lsize= 10240kB`).
    *   Includes a prominent `[Cancel]` button that safely halts the FFmpeg subprocess.

---

## 3. Screen 3: Settings & Workspace Configuration
An interface dedicated to managing background engines, hotkeys, and model directories.

```
┌────────────────────────────────────────────────────────┐
│  SETTINGS                                          [X] │
├─────────────────┬──────────────────────────────────────┤
│  • General      │  WHISPER.CPP OFFLINE TRANSLATION     │
│  • Hotkeys      │  Manage local on-device AI engines   │
│  • AI Models    │                                      │
│  • Diagnostics  │  [ tiny.en (75MB)   ]  [Download]    │
│                 │  [ base.en (145MB)  ]  [Installed]   │
│                 │  [ small.en (460MB) ]  [Download]    │
│                 ├──────────────────────────────────────┤
│                 │  SLIDE CHANGE SENSITIVITY            │
│                 │  OpenCV Pixel Diff SSIM Threshold    │
│                 │  [========|=============] 65%        │
└─────────────────┴──────────────────────────────────────┘
```

### 🧩 Layout Components & States
*   **Navigation sidebar (Left)**: Minimal tab structure (General, Keyboard Shortcuts, AI Models, Telemetry & Privacy).
*   **Model Downloader (Active Tab: AI Models)**:
    *   Listing of Whisper.cpp model sizes (Tiny, Base, Small).
    *   Dynamic download button showing active download progress percentage bar during fetch.
*   **Slide Detection Threshold Sliders**:
    *   *SSIM Sensitivity slider*: Scale 0-100% to tune layout-change triggers.
*   **Hotkey Remapping Grid (Active Tab: Keyboard Shortcuts)**:
    *   Scrollable list of keyboard shortcuts (e.g., `Start Recording: ⌘ + R`).
    *   Allows clicking on a hotkey input to record a new key-combo.
    *   Warning banner system if a key conflicts with another application or macOS global key combinations.
