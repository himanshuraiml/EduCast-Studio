# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Higher-ed professors, STEM lecturers, and technical educators recording structured course lectures, slide presentations, and coding walkthroughs.

## Product Purpose
Studio-grade desktop lecture recording and post-recording editing workstation that produces broadcast-quality educational video without presentation drift, complex OBS orchestration, or generic SaaS aesthetics.

## Positioning
An instrument-grade educational workstation (DaVinci Resolve / Apple Pro Apps caliber) with deterministic dual-theme design tokens, native libobs multi-track capture (screen, camera, mic, system audio), and seamless quick/refine editing where post-recording cuts and trims accurately survive export.

## Operating Context
Desktop application (macOS and Windows via Tauri v2) used during live lecture recordings, technical demonstrations, code walkthroughs, and post-session editing in university studios, home offices, and lecture halls under varied lighting conditions (demanding high-fidelity Dark and Light themes).

## Capabilities and Constraints
- Native media capture engine (libobs) with zero presentation timestamp (PTS) drift.
- Multi-track recording: composite program feed, raw camera, raw screen, and discrete audio tracks (mix, mic, system).
- Dual theme system: Studio Dark ground (`#0D0F11`), Studio Light ground (`#F5F3F0`), and dynamic OS System preference sync.
- Pre-flight onboarding setup wizard (`StudioSetup.tsx`) with instant live theme preview, source checks, and audio calibration.
- Post-recording review workspace with Quick mode (stream-copy cut/trim) and Refine mode (spatial layout and re-compositing).
- Offline, local-first operation with zero mandatory cloud telemetry.

## Brand Commitments
- Precision broadcast instrument aesthetic: neutral grounds, crisp borders, high-contrast typography (Saira, JetBrains Mono, Geist).
- Zero AI slop: no generic purple-to-blue SaaS gradients, no nested card bloat, no un-tokenized ad-hoc hex classes, no brittle `!important` CSS overrides.
- State-exclusive saturated color: red (`--tally`) for on-air, amber (`--armed`) for preview/arming, green (`--good`) for confirmed/pass, cyan (`--sel`) for selection.

## Evidence on Hand
- Design specifications in `doc/studio_architecture_plan.md` and `doc/key_screens_design_guide.md`.
- Phase 0b design system tokens and primitives (`Deck`, `Tally`, `Meter`, `Key`, `Card`, `Tag`, `StepBar`, `Switch`, `Timeline`).

## Product Principles
1. **Instrument, Not a Template**: Built like pro broadcast hardware; controls are tactile, functional, and devoid of gratuitous decorative fluff.
2. **True Dual-Theme Fidelity**: Light and Dark modes are first-class, intentional palettes with verified contrast ratios and zero flash of unstyled content.
3. **Honesty Over Illusion**: Disk costs, export times, audio meters, and rendering modes tell the exact truth to the educator.
4. **Resilient Local Workflow**: Recordings never fail silently; crash recovery and stream-level accuracy take priority.

## Accessibility & Inclusion
- Strict WCAG AA contrast compliance (≥ 4.5:1 for body copy, ≥ 3:1 for UI controls) across both Light and Dark themes.
- Clear `:focus-visible` rings (`var(--sel)`), dual-state indicators (color + symbol/text), and respect for `prefers-color-scheme` and `prefers-reduced-motion`.
