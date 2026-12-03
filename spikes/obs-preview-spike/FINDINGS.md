# Phase 0 spike — findings

Ran on this machine: macOS 27.0 (Build 26A428), Apple M5, arm64. Tested against
OBS.app 32.2.2 installed via `brew install --cask obs` (gives a real, signed
libobs build without building it from source — see "How this was built"
below). **macOS only.** Windows has not been tested; no Windows machine was
available in this environment. Everything below verifies the macOS half of
the Phase 0 pass criteria in `doc/studio_architecture_plan.md`.

## Verdict: pass, with one real follow-up

The thing this spike exists to de-risk — can a libobs-rendered surface live
inside a Tauri window as a sibling of the WKWebView, without fighting it —
works. No crash, no code-signing block, no z-order tearing.

| Pass criterion | Result |
|---|---|
| Renders at bounded region, not fullscreen | **Pass.** A plain `NSView`, positioned and sized exactly where the DOM's `#reserved` box was, filled edge to edge with content driven from Rust — screenshots in this session show a solid controlled colour (`#32D74B`) matching a header/footer of ordinary DOM chrome above and below it, no gap. |
| DOM chrome lays out around it without tearing/z-order artefacts | **Pass.** The HTML header and footer stayed visibly correct and undisturbed in every screenshot, including through window resize. |
| Region tracks window resize | **Pass, mechanism-level.** On resize, both the NSView's frame and `obs_display_resize`'s physical pixel dimensions updated correctly every time (confirmed via log: `resize -> logical 1400x850 scale=2 region 1400x750 physical 2800x1500`, matching the real window change). See the follow-up below for what does *not* automatically follow from that. |
| DOM content placed *over* the native surface | **Not tested — deliberately.** `doc/studio_architecture_plan.md` already resolved this by giving `Stage` a type signature that refuses children, so nothing is meant to ever sit over the surface in production. Testing an arrangement the design forbids wasn't worth the time. |
| No measurable frame drops when the webview re-renders | **Not rigorously measured.** No frame-timing instrumentation was wired up. Qualitatively, the color fill was stable across every screenshot with no visible tearing or flicker. Real measurement should happen in Phase 1's vertical slice, against actual moving content. |

## The one real follow-up: canvas resolution vs. display viewport

These are two different things, and only one of them is resized by the code
in this spike:

- `obs_reset_video(&ovi)` sets the **compositing canvas** size — this is the
  fixed-resolution image the whole scene renders into, set once at video
  startup in this spike (2000×1080 physical, matching the window's initial
  size).
- `obs_display_resize(display, cx, cy)` resizes the **display's own
  viewport** — the swapchain attached to the NSView.

Resizing the window in this spike correctly grew the NSView and correctly
called `obs_display_resize` with the new physical size, but the *canvas*
stayed fixed at its original 2000×1080. The result: the original canvas
image kept rendering at its original size in the corner of the now-larger
view, with the newly exposed area showing OBS's own uninitialized/no-content
fill color rather than anything we controlled.

This is not a defect in the embedding mechanism — it is a missing second
step. Production code that wants the preview to genuinely track window
resize needs to also call `obs_reset_video` (or manage canvas size via
`obs_view`) on resize, not just `obs_display_resize`. Worth scoping
explicitly into Phase 1 or Phase 3 rather than assuming it falls out for
free.

A secondary, smaller version of the same class of issue: this spike's test
content was a `color_source` created with an explicit fixed pixel size, so
even calling `obs_source_update` with new width/height on resize didn't
visibly grow it (color sources apparently don't reflow to arbitrary
settings changes the way this spike expected). This doesn't generalize to
production — a live screen or camera capture source has no such fixed
pixel size to begin with — but it cost real debugging time before the
canvas-vs-viewport distinction above became clear as the actual explanation
for the remaining gap.

## Other things confirmed along the way, worth keeping

- **No code-signing / hardened-runtime block.** Confirmed directly: a
  standalone `dlopen()` of an OBS-signed plugin bundle from an unrelated,
  unsigned test binary works fine as long as the OBS Frameworks directory
  is on the loader's rpath. Whatever blocks Apple/OBS-signed plugins from
  loading into a different process, it isn't Library Validation here.
- `obs_add_module_path`'s `%module%`-glob discovery (used by
  `obs_load_all_modules`) did not find OBS.app's plugins in this
  environment for reasons not fully chased down — worth a real fix, not a
  spike concern. Explicit `obs_open_module` + `obs_init_module` per plugin
  bundle worked on the first try and is what the spike code uses.
- `obs_display_create` renders nothing on its own — it only allocates the
  swapchain. A draw callback that calls `obs_render_main_texture()` is
  required to actually blit the composited scene into it, every frame.
  Easy to miss; cost real time here.
- `gs_window.view` (the macOS half of `gs_init_data`) takes a bare
  `NSView*`, exactly as `doc/studio_architecture_plan.md` assumed based on
  the header. Confirmed by reading `libobs/graphics/graphics.h` directly
  against the version actually installed.
- `screen_capture` (the modern ScreenCaptureKit-based source in
  `mac-capture.plugin`) needs Screen Recording (TCC) consent and a
  target-display setting; neither was pursued to completion here since it
  wasn't necessary to answer the actual embedding question. Worth revisiting
  in Phase 1's vertical slice, where a real capture source is required
  anyway.

## How this was built (so it can be rebuilt or ported)

No libobs build from source. `brew install --cask obs` installs a complete,
signed `libobs.framework` plus every plugin, inside `/Applications/OBS.app`.
The matching C headers (not shipped by the cask) were sparse-checked-out
from `obsproject/obs-studio` at git tag `32.2.2` — the exact version string
read from `OBS.app/Contents/Info.plist` — without cloning or building the
rest of the repo.

The Rust FFI in `src/obs_sys.rs` is hand-written against those headers, not
bindgen-generated — deliberate for a throwaway spike, and it declares only
the handful of functions this file calls. Production integration should
generate real bindings.

## What this does *not* answer

- **Windows.** Nothing here has been run on Windows. The equivalent
  mechanism (`gs_window.hwnd`, a child `HWND` positioned over a region of
  the window, likely via `tao`'s `raw-window-handle`) still needs its own
  spike on real Windows hardware or a Windows CI runner before Phase 0 can
  be called complete for both platforms, per the plan's own pass criteria.
- **A real, moving capture source.** The proof here is a static colour, by
  necessity (no Screen Recording permission available non-interactively in
  this environment). Phase 1's vertical slice is where a genuine screen
  capture needs to render through this same path.
- **Frame-drop measurement.** Qualitative only, as noted above.
