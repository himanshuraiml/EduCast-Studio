import { useEffect, useRef } from "react";

export interface StageRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * StageProps deliberately has no `children`. Stage owns the region a native
 * preview surface (a libobs NSView/HWND) is embedded into, over the webview —
 * nothing can be layered inside it. Enforcing that in the type signature is
 * what stops a floating overlay from being reintroduced over the stage later.
 */
interface StageProps {
  onRegionChange: (region: StageRegion) => void;
  className?: string;
  /** Shown only until a native surface is attached (Phase 1); Stage has no other visual content. */
  placeholder?: React.ReactNode;
  /**
   * Bump this (e.g. on every CSS transform change) to force Stage to
   * re-measure and re-report its region. A CSS `transform` on an ancestor
   * (the Region Zoom scale) changes Stage's painted screen rect without
   * changing its layout box, so ResizeObserver never fires for it — the
   * native surface would otherwise stay stuck at its pre-zoom rect.
   */
  recomputeSignal?: unknown;
}

// Stage fills its nearest positioned ancestor via absolute inset-0, not
// width/height 100%. A percentage height on a flex item's child only
// resolves once the browser treats that flex item's flex-basis-derived size
// as "definite" — real engines are inconsistent about this in a nested
// flex-column chain, and get it wrong silently (the child collapses to its
// content's intrinsic height instead of erroring). Callers must give Stage's
// parent `position: relative` and a resolved size of its own (e.g. `flex-1
// relative` in a flex column) — absolute positioning against that has no
// such ambiguity.

export default function Stage({ onRegionChange, className = "", placeholder, recomputeSignal }: StageProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reportNow = () => {
      const rect = el.getBoundingClientRect();
      onRegionChange({ x: rect.x, y: rect.y, w: rect.width, h: rect.height });
    };

    // At most one report per animation frame.
    let reportRaf: number | null = null;
    const report = () => {
      if (reportRaf != null) return;
      reportRaf = requestAnimationFrame(() => {
        reportRaf = null;
        reportNow();
      });
    };

    reportNow();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    window.addEventListener("scroll", report, true);

    // Ancestor CSS transforms (Region Zoom's scale) change Stage's painted
    // rect without changing its layout box, so ResizeObserver never fires
    // for them. recomputeSignal bumps on every such change; poll via rAF
    // for the duration of the transform transition so the native surface
    // tracks the animation instead of jumping straight to the end state.
    let rafId: number | null = null;
    if (recomputeSignal !== undefined) {
      const start = performance.now();
      const tick = (now: number) => {
        reportNow();
        if (now - start < 300) {
          rafId = requestAnimationFrame(tick);
        }
      };
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", report, true);
      if (rafId != null) cancelAnimationFrame(rafId);
      if (reportRaf != null) cancelAnimationFrame(reportRaf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onRegionChange, recomputeSignal]);

  return (
    <div
      ref={ref}
      data-stage-surface
      className={`absolute inset-0 bg-[var(--g0)] ${className}`}
    >
      {placeholder}
    </div>
  );
}
