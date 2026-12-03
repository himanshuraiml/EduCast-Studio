---
name: EduCast Studio
description: Precision broadcast instrument and lecture capture workstation for technical educators
colors:
  dark-g0: "#0D0F11"
  dark-g1: "#14171A"
  dark-g2: "#1C2024"
  dark-g3: "#252A2F"
  dark-border: "#2B3136"
  dark-border-subtle: "#3A4148"
  dark-text-primary: "#E9ECEF"
  dark-text-secondary: "#AEB6BD"
  dark-text-muted: "#7C858D"
  dark-text-dim: "#565E66"
  light-g0: "#F5F3F0"
  light-g1: "#FFFFFF"
  light-g2: "#F7F5F2"
  light-g3: "#ECEAE7"
  light-border: "#E3DED8"
  light-border-subtle: "#CEC8C0"
  light-text-primary: "#1C1917"
  light-text-secondary: "#44403C"
  light-text-muted: "#78716C"
  light-text-dim: "#A8A29E"
  tally: "#FF3B30"
  armed: "#FFB020"
  good: "#2FD35F"
  selection: "#3FD0E6"
typography:
  display:
    fontFamily: "Saira Condensed, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "0.06em"
  headline:
    fontFamily: "Saira Condensed, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.08em"
  title:
    fontFamily: "Saira, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "normal"
  body:
    fontFamily: "Saira, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "normal"
  label:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "0.05em"
  caption:
    fontFamily: "Sans, ui-sans-serif, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "normal"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.selection}"
    textColor: "#06181C"
    rounded: "{rounded.md}"
    padding: "6px 14px"
  button-stop:
    backgroundColor: "{colors.tally}"
    textColor: "#FFFFFF"
    rounded: "{rounded.md}"
    padding: "6px 14px"
  card-default:
    backgroundColor: "{colors.dark-g1}"
    textColor: "{colors.dark-text-primary}"
    rounded: "{rounded.lg}"
    padding: "12px"
---

# Design System: EduCast Studio

## Overview

**Creative North Star: "The Broadcast Control Room"**

EduCast Studio is designed as an instrument-grade workstation for technical educators. Inspired by professional broadcast hardware (DaVinci Resolve, Ableton, and Apple Pro Video tools), every pixel prioritizes operational clarity, visual honesty, and reduced cognitive load during high-stakes recording sessions.

The interface eschews generic AI slop: no frivolous purple-to-blue SaaS gradients, no nested card bloat, no gratuitous glassmorphic blurs over critical controls, and no low-contrast text. Surfaces are structured around neutral grounds that prevent color bias when inspecting lecture slides and camera feeds. Saturated color is strictly quarantined for real-time operational state.

### Key Characteristics:
- **Calibrated Neutral Grounds:** Pure chromatic neutrality across Dark (`#0D0F11`) and Light (`#F5F3F0`) modes to ensure unbiased judgment of lecture video and slide graphics.
- **State-Quarantined Chromatic Accents:** Saturated red (`--tally`), amber (`--armed`), green (`--good`), and cyan (`--sel`) are reserved entirely for operational telemetry, recording state, and selections.
- **Dual-Theme First-Class Parity:** Light and Dark modes are engineered with equal contrast rigor (WCAG AA ≥ 4.5:1 for body copy, ≥ 3:1 for controls), synchronizing smoothly with the educator's operating system.
- **Instrument Typography:** Condensed uppercase labels for control room decks (`Saira Condensed`), crisp monospace readouts for timecode and levels (`JetBrains Mono`), and neutral legibility for documentation and prompters (`Geist`).

---

## Colors

The palette is divided strictly into neutral grounds and state-exclusive indicators.

### Primary & Accent
- **Scope Cyan / Selection** (`#3FD0E6`): Active selection, primary confirmation triggers, timeline playhead, and focus indicators.
- **On-Air Tally Red** (`#FF3B30`): Active recording, critical stop controls, and live broadcast warnings.
- **Armed Amber** (`#FFB020`): Standby, paused capture, preview arming, and chapter edit markers.
- **Confirmed Good Green** (`#2FD35F`): Validated audio levels, successful hardware checks, and healthy disk telemetry.

### Neutral Grounds (Dark Theme)
- **Ground G0** (`#0D0F11`): Base workspace floor and canvas surround.
- **Deck G1** (`#14171A`): Control-room decks, top toolbars, and timeline backgrounds.
- **Raised G2** (`#1C2024`): Card surfaces, secondary containers, and inspector frames.
- **Control G3** (`#252A2F`): Tactile button bodies, input wells, and segmented controls.
- **Dividers Line 1 & Line 2** (`#2B3136`, `#3A4148`): Crisp hairline boundaries separating modular panels.

### Neutral Grounds (Light Theme)
- **Ground G0** (`#F5F3F0`): Daylight lecture-hall canvas floor.
- **Deck G1** (`#FFFFFF`): Crisp elevated deck surfaces and control panels.
- **Raised G2** (`#F7F5F2`): Neutral card wells and segmented backgrounds.
- **Control G3** (`#ECEAE7`): Tactile button grounds and hover states.
- **Dividers Line 1 & Line 2** (`#E3DED8`, `#CEC8C0`): Sharp delineation lines preventing panel bleeds.

### Named Rules
**The State Quarantine Rule.** Saturated color belongs only to state indicators (recording, error, pass, armed, selection). Navigation, chrome, sidebars, and structural backgrounds must remain neutral.
**The No-Faux-Gradient Rule.** Never use decorative multi-color gradients on UI surfaces, buttons, or card borders. Buttons are solid instrument keys.

---

## Typography

**Display / Header Font:** Saira Condensed (with ui-sans-serif, system-ui fallback)
**UI & Body Font:** Geist / Saira (with -apple-system, sans-serif fallback)
**Numeric & Telemetry Font:** JetBrains Mono (with ui-monospace, monospace fallback)

**Character:** Utilitarian, authoritative, and compact. Mimics physical rack-mounted broadcast units where text density and immediate scanability matter most.

### Hierarchy
- **Deck & Section Titles:** Saira Condensed (700, 14px–18px, letter-spacing 0.08em, uppercase): Used for Deck titles, StepBar milestones, and inspector headers.
- **Body & Prompter:** Geist / Saira (400–500, 13px, line-height 1.45): Primary text for descriptions, teleprompter scripts, and options.
- **Telemetry & Numbers:** JetBrains Mono (500–700, 10px–12px, tabular-nums): Timecode counters, decibel readouts, storage telemetry, and keyboard shortcuts.

### Named Rules
**The Tabular Numbers Rule.** Every numeric display (timecodes, FPS, dB meters, disk counters, percentages) must use tabular-nums on JetBrains Mono so layouts never jitter as values change.

---

## Layout

The layout is an uncompromising 3-zone broadcast workspace:
1. **Top Deck (Height: 52px):** Fixed instrument bar hosting Tally status, Scene Layout presets, Audio VU meters, Settings, and Master Transport keys.
2. **Main Stage & Side Panel:**
   - **Central Stage:** GPU/libobs native preview area surrounded by neutral matte.
   - **FrameRail (Below Stage):** Tactile toggles for Camera, Annotations, and Live Zoom.
   - **Right Inspector / SidePanel (Width: 256px–280px):** Teleprompter script, chapter tagging, and live recording plan telemetry.
3. **Bottom Multi-Track Timeline (Height: 144px–196px):** Single unified scrub bar hosting segments, layout transitions, slide triggers, quiz checkpoints, and waveform meters.

---

## Elevation & Depth

EduCast Studio is flat-by-default with structural hairline borders. Depth is communicated through tonal stepping (`--g0` → `--g1` → `--g2` → `--g3`) rather than heavy blurred drop-shadows.

### Shadow Vocabulary
- **Shadow Sm** (`0 1px 3px rgba(0,0,0,0.30)`): Subtle separation on floating deck controls.
- **Shadow Lg / Modal** (`0 20px 60px rgba(0,0,0,0.60)`): Applied strictly to focused overlay dialogs (Preferences, Export, Quiz Checkpoints).

### Named Rules
**The Tonal Layering Rule.** Surfaces indicate depth by brightness stepping, not drop-shadow blur. Floating elements have a 1px border (`var(--ln)`) and a single-step darker/lighter ground.

---

## Shapes

- **Base Radius:** 6px–8px (`var(--r-sm)`, `var(--r)`).
- **Cards & Modals:** 12px–16px (`var(--r-lg)`, `var(--r-xl)`).
- **Controls & Keys:** 4px–6px rounded rectangles.
- **Badges & Pills:** Full pill (`9999px`) for recording tallies and status indicators.

---

## Components

### Keys (Buttons)
- **Shape:** Rectangular with 6px radius (`rounded-md`).
- **Default:** `bg-[var(--g3)] text-[var(--t1)] border-[var(--ln2)] hover:text-[var(--t0)] hover:border-[var(--sel-l)]`
- **Primary / Record:** Solid cyan or tally red with high-contrast text (`text-[var(--on-sel)]` or `text-white`).
- **Tactility:** 150ms transition, clear `:focus-visible` 2px cyan outline ring.

### Cards
- **Shape:** 8px–12px radius with 1px border (`border-[var(--ln)]`).
- **Default Background:** `bg-[var(--g1)]` or `bg-[var(--g2)]`.
- **Selected State:** Cyan wash (`bg-[var(--sel-w)] border-[var(--sel-l)]`).

### Switches & Segmented Controls
- **Segmented Control:** Recessed well (`bg-[var(--g0)]`) with raised active pill (`bg-[var(--g3)] text-[var(--t0)]`).
- **Toggle Switch:** 26×15px rounded track with smooth 10px circular thumb. Checked state fills with `--good` (Green) or `--sel` (Cyan).

---

## Do's and Don'ts

### Do:
- **Do** test every screen in both Dark and Light themes to verify contrast and visual balance.
- **Do** use semantic CSS custom properties (`var(--g0)`, `var(--t0)`, `var(--ln)`) for all styling.
- **Do** provide live tactile feedback on theme selection in both Onboarding and Settings.
- **Do** synchronize with the operating system's `prefers-color-scheme` when System preference is chosen.

### Don't:
- **Don't** write hardcoded Tailwind hex classes (`bg-[#0d0d0d]`, `text-[#c0c1ff]`) or inline color styles.
- **Don't** add decorative purple/indigo neon glows or AI slop gradients.
- **Don't** use `!important` CSS rules to override theme colors.
- **Don't** allow a Flash of Unstyled Content (FOUC) when loading the app.
