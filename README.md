# EduCast Studio

A professional recording and presentation workstation built for educators. Capture your screen, camera, and audio simultaneously — add a teleprompter, live captions, multi-camera switching, and export polished lecture videos in one click.

> **Screenshot coming soon**

---

## Features

- **Multi-layout canvas** — five compositing layouts (full-screen, picture-in-picture, side-by-side, focus, and presenter) switchable live with keyboard shortcuts
- **Multi-camera switching** — cut between multiple connected cameras in real time (Alt+1–9)
- **Teleprompter** — scrolling script with center-focus highlight, mirror mode, reading margin guides, and voice-follow smart pause
- **Live transcription** — real-time captions via Whisper.cpp or Web Speech API
- **Audio mixer** — multi-channel routing, per-track levels, and a live input meter
- **Timeline & chapters** — mark chapter points during recording; visualise all tracks
- **SCORM export** — package recordings as SCORM 1.2 / 2004 packages for LMS upload
- **Light & dark theme** — system-aware with a manual override
- **Hotkey remapping** — all session shortcuts are fully user-configurable

---

## Download

Pre-built installers are published on the [Releases](https://github.com/himanshuraiml/EduCast-Studio/releases) page for every tagged version.

| Platform | Installer | Notes |
|---|---|---|
| **macOS** (Apple Silicon) | `EduCast.Studio_*_aarch64.dmg` | M1 / M2 / M3 / M4 |
| **macOS** (Intel) | `EduCast.Studio_*_x64.dmg` | 2019 and earlier Macs |
| **Windows** (64-bit) | `EduCast.Studio_*_x64-setup.exe` | Windows 10 / 11 |

### First-run on macOS (unsigned build)
Because the app is not notarised yet, Gatekeeper will block it on first launch:
1. Right-click the `.app` → **Open**
2. Click **Open** again in the dialog

### First-run on Windows (SmartScreen)
1. Click **More info** in the SmartScreen dialog
2. Click **Run anyway**

---

## Build from Source

### Prerequisites

| Tool | Version |
|---|---|
| Node.js | 20+ |
| Rust | 1.77+ (stable) |
| Tauri CLI | v2 (`npm i -g @tauri-apps/cli`) |

### Steps

```bash
# Clone
git clone https://github.com/himanshuraiml/EduCast-Studio.git
cd EduCast-Studio

# Install JS dependencies
npm install

# Development server
npm run tauri dev

# Production build (outputs to src-tauri/target/release/bundle/)
npm run tauri build
```

---

## Release a New Version

Tagging a commit triggers the [GitHub Actions release workflow](.github/workflows/release.yml), which compiles installers for all three platforms and publishes them as a draft GitHub Release.

```bash
git tag v1.0.0
git push origin main --tags
```

Review the draft on the Releases page, then publish it when ready.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Shell | [Tauri 2](https://tauri.app) (Rust) |
| UI | React 19 + TypeScript |
| Styling | Tailwind CSS v3 |
| State | Zustand |
| Animation | Framer Motion |
| Bundler | Vite 7 |
| Testing | Vitest + WebdriverIO |

---

## Project Structure

```
src/
  components/       UI components (canvas, teleprompter, timeline, …)
  services/         Camera, mic, recording, multi-camera switching
  store/            Zustand stores (devices, recording, captions, theme, …)
  workers/          Off-thread compositor worker
  export/           SCORM packaging
src-tauri/          Rust backend (Tauri 2)
.github/workflows/  CI (lint + test) and release (cross-platform build)
```

---

## License

MIT © [Himanshu Rai](https://www.linkedin.com/in/himanshurai14/)
