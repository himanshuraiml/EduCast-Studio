---
name: Studio Precision
colors:
  surface: '#0b1326'
  surface-dim: '#0b1326'
  surface-bright: '#31394d'
  surface-container-lowest: '#060e20'
  surface-container-low: '#131b2e'
  surface-container: '#171f33'
  surface-container-high: '#222a3d'
  surface-container-highest: '#2d3449'
  on-surface: '#dae2fd'
  on-surface-variant: '#c7c4d7'
  inverse-surface: '#dae2fd'
  inverse-on-surface: '#283044'
  outline: '#908fa0'
  outline-variant: '#464554'
  surface-tint: '#c0c1ff'
  primary: '#c0c1ff'
  on-primary: '#1000a9'
  primary-container: '#8083ff'
  on-primary-container: '#0d0096'
  inverse-primary: '#494bd6'
  secondary: '#b9c8de'
  on-secondary: '#233143'
  secondary-container: '#39485a'
  on-secondary-container: '#a7b6cc'
  tertiary: '#ffb2b7'
  on-tertiary: '#67001b'
  tertiary-container: '#ff516a'
  on-tertiary-container: '#5b0017'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#e1e0ff'
  primary-fixed-dim: '#c0c1ff'
  on-primary-fixed: '#07006c'
  on-primary-fixed-variant: '#2f2ebe'
  secondary-fixed: '#d4e4fa'
  secondary-fixed-dim: '#b9c8de'
  on-secondary-fixed: '#0d1c2d'
  on-secondary-fixed-variant: '#39485a'
  tertiary-fixed: '#ffdadb'
  tertiary-fixed-dim: '#ffb2b7'
  on-tertiary-fixed: '#40000d'
  on-tertiary-fixed-variant: '#92002a'
  background: '#0b1326'
  on-background: '#dae2fd'
  surface-variant: '#2d3449'
typography:
  headline-lg:
    fontFamily: Geist
    fontSize: 32px
    fontWeight: '700'
    lineHeight: '1.2'
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Geist
    fontSize: 24px
    fontWeight: '600'
    lineHeight: '1.3'
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Geist
    fontSize: 18px
    fontWeight: '600'
    lineHeight: '1.4'
  body-lg:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: '400'
    lineHeight: '1.6'
  body-md:
    fontFamily: Geist
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.5'
  body-sm:
    fontFamily: Geist
    fontSize: 13px
    fontWeight: '400'
    lineHeight: '1.5'
  label-md:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '500'
    lineHeight: '1'
    letterSpacing: 0.05em
  label-sm:
    fontFamily: JetBrains Mono
    fontSize: 10px
    fontWeight: '500'
    lineHeight: '1'
    letterSpacing: 0.05em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  base: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  gutter: 16px
  margin: 24px
---

## Brand & Style

This design system is engineered for **EduCast Studio**, a high-performance environment for modern educators and content creators. The brand personality is authoritative yet enabling—positioning the software as a sophisticated instrument rather than a basic tool.

The visual style follows a **Modern Technical** aesthetic with a **Dark-First** priority. It blends elements of **Minimalism** (to reduce cognitive load during complex recording sessions) and **Glassmorphism** (to create depth without sacrificing screen real estate). The interface should feel like a high-end physical recording console: tactile, responsive, and impeccably organized. 

The emotional response should be one of "Command and Focus." By using a dark slate foundation, the content being created (video, slides, or code) remains the hero, while the UI provides a supportive, non-distracting frame.

## Colors

The palette is anchored in a **Deep Slate/Charcoal** spectrum to provide a stable, low-strain background for long-duration usage.

- **Primary (Indigo #6366f1):** Used for primary actions, active recording states, and focus indicators. It provides a vibrant, professional contrast against the dark background.
- **Secondary (Slate #94a3b8):** Used for supporting text, inactive icons, and secondary information to maintain hierarchy.
- **Tertiary (Rose #f43f5e):** Reserved exclusively for "Live," "Recording," or "Critical Error" states, ensuring immediate visual recognition of high-stakes actions.
- **Neutral/Background (#0f172a):** The base canvas.
- **Surface (#1e293b):** Applied to panels and cards with 80% opacity and a backdrop blur (12px) to create a sense of layered sophistication.

## Typography

This design system utilizes **Geist** for its core typography—a typeface designed for precision, legibility, and a distinct technical feel. It is paired with **JetBrains Mono** for labels, timecodes, and metadata to reinforce the "Studio" instrument aesthetic.

- **Headlines:** Use tight letter spacing and bold weights to create a strong visual anchor.
- **Body:** Standardized at 14px for density-heavy dashboard views, ensuring readability without wasting space.
- **Monospace Labels:** Use these for any technical data, such as FPS, bitrate, or timestamps.
- **Mobile scaling:** For screen sizes below 768px, `headline-lg` should scale down to 24px (`headline-md` equivalent).

## Layout & Spacing

The layout is built on a **12-column fluid grid** optimized for a 1920x1080 canvas. Given the complexity of a studio interface, we use a **4px base unit** to allow for high-density information architecture while maintaining "breathability."

- **Panels:** Use a fixed-width sidebar strategy (typically 280px or 320px) for tools and assets, allowing the central "Canvas" or "Stage" to fluidly adapt.
- **Gutters:** Standardized at 16px to keep elements distinct but tightly coupled.
- **Margins:** A 24px outer safe area is maintained to prevent the UI from feeling cramped against the display edge.
- **Responsive behavior:** On smaller viewports, panels should collapse into side-drawers or bottom-sheets to prioritize the primary preview area.

## Elevation & Depth

Depth in this design system is communicated through **Tonal Layering** and **Subtle Outlines** rather than heavy shadows, which can muddy a dark interface.

1.  **Level 0 (Base):** Background (#0f172a).
2.  **Level 1 (Panels):** Surface (#1e293b) with a 1px border (#334155).
3.  **Level 2 (Popovers/Modals):** Surface (#1e293b) with a 1px border (#475569) and a 16px soft black shadow (0% offset, 20% opacity).
4.  **Interactive Focus:** Elements should use a 2px Indigo (#6366f1) outline when focused or active.

**Glassmorphism:** Use `backdrop-filter: blur(12px)` on all panels to provide a sense of transparency and light passing through the interface, which prevents the dark mode from feeling "heavy."

## Shapes

The shape language is **Soft (0.25rem)**, emphasizing precision and a professional "pro-app" feel. 

- **Components:** Standard buttons, input fields, and chips use a 4px (0.25rem) radius.
- **Containers:** Main panels and cards use an 8px (0.5rem) radius to define major layout areas.
- **Indicators:** Elements like recording status lights or notification dots remain perfectly circular (50% radius) to contrast against the structured grid.

## Components

- **Buttons:** 
  - *Primary:* Solid Indigo (#6366f1) with white text. 
  - *Secondary:* Transparent background with a 1px Slate-700 border and Slate-200 text.
  - *State:* Hovering should lighten the background color by 10%; active states should involve a slight scale-down (98%).

- **Input Fields:** Darker than the panel surface (#0f172a) with a subtle 1px border. Focus state triggers the Indigo border and a soft indigo outer glow.

- **Recording Pulse:** The "Live" or "Rec" component must feature a 2-second infinite pulse animation: a semi-transparent Rose ring expanding from the center of the icon.

- **Sliders/Toggles:** 
  - Sliders use a thick Slate-700 track and a white/Indigo handle for high visibility.
  - Toggles (Switches) use the Indigo color for the "On" state and have a tactile "click" animation.

- **Dual Indicators:** All critical status icons (e.g., Mic Muted, Camera Off) must use both a color change and an icon strike-through/change to ensure accessibility for color-blind users.

- **Timeline/Playhead:** A vertical Indigo line with a 1px width, featuring a diamond-shaped head for precision scrubbing.