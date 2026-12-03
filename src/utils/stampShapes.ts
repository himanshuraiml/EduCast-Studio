import { StrokePoint } from "../types";

/** Consecutive-pair line segments — [p0,p1], [p1,p2], ... — never a closed loop back to p0. */
function segments(points: StrokePoint[]): StrokePoint[][] {
  const out: StrokePoint[][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    out.push([points[i], points[i + 1]]);
  }
  return out;
}

/**
 * Educational stamp glyphs (➔ ✓ ★ ⚠ ?) are placed via the same ink-stroke
 * pipeline as freehand drawing (local canvas preview + native overlay
 * compositing in strokes.rs), rather than as rendered text — there's no
 * font-rasterization path on the native side. `size` is in the same units
 * as the click point (pixels when given absolute canvas coordinates).
 *
 * Both renderers auto-smooth any single stroke of 3+ points into a Bézier
 * curve (right for freehand ink, wrong for a star's points or a triangle's
 * corners), so straight-edged shapes here are built from separate 2-point
 * segments instead of one long polyline — only the question mark's hook
 * wants the curve, so it's left as one multi-point stroke.
 */
export function getStampShapes(glyph: string, size: number): StrokePoint[][] {
  const s = size;
  switch (glyph) {
    case "➔":
      return segments([
        { x: -s, y: 0 },
        { x: s, y: 0 },
      ]).concat(
        segments([
          { x: s * 0.35, y: -s * 0.55 },
          { x: s, y: 0 },
          { x: s * 0.35, y: s * 0.55 },
        ])
      );

    case "✓":
      return segments([
        { x: -s * 0.6, y: -s * 0.05 },
        { x: -s * 0.15, y: s * 0.55 },
        { x: s * 0.75, y: -s * 0.55 },
      ]);

    case "★": {
      const outer = s;
      const inner = s * 0.42;
      const points: StrokePoint[] = [];
      for (let i = 0; i <= 10; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        points.push({ x: r * Math.cos(angle), y: r * Math.sin(angle) });
      }
      return segments(points);
    }

    case "⚠":
      return segments([
        { x: 0, y: -s },
        { x: s * 0.9, y: s * 0.7 },
        { x: -s * 0.9, y: s * 0.7 },
        { x: 0, y: -s },
      ]).concat([
        [
          { x: 0, y: -s * 0.35 },
          { x: 0, y: s * 0.15 },
        ],
        [{ x: 0, y: s * 0.42 }],
      ]);

    case "?": {
      const hook: StrokePoint[] = [];
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const angle = -Math.PI * 0.15 + t * Math.PI * 1.5;
        hook.push({
          x: s * 0.15 + s * 0.55 * Math.cos(angle),
          y: -s * 0.55 + s * 0.55 * Math.sin(angle),
        });
      }
      hook.push({ x: hook[hook.length - 1].x, y: s * 0.25 });
      return [hook, [{ x: hook[0].x, y: s * 0.7 }]];
    }

    default:
      return [[{ x: 0, y: 0 }]];
  }
}
