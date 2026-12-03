import type { HTMLAttributes } from "react";

export type BlockKind =
  | "kept"
  | "removed"
  | "layout"
  | "zoom"
  | "slide"
  | "chapter"
  | "overlay"
  | "stroke"
  | "audio";

export interface BlockProps extends HTMLAttributes<HTMLDivElement> {
  kind: BlockKind;
  /** Left offset and width as percentages of the track (0–100). */
  leftPct: number;
  widthPct: number;
  selected?: boolean;
}

const KIND_STYLES: Record<BlockKind, string> = {
  // Kept segments: solid.
  kept: "bg-[var(--g3)] border-[var(--ln2)] text-[var(--t1)]",
  // Removed segments: hatched, duration still shown.
  removed:
    "border-[var(--ln2)] text-[var(--t3)] [background-image:repeating-linear-gradient(45deg,var(--g2)_0,var(--g2)_4px,var(--g1)_4px,var(--g1)_8px)]",
  // Layout blocks: selection cyan.
  layout: "bg-[var(--sel-w)] border-[var(--sel-l)] text-[var(--sel)]",
  // Zoom blocks: armed amber.
  zoom: "bg-[var(--armed-wash)] border-[var(--armed-line)] text-[var(--armed)]",
  // Slide blocks: neutral slate with crisp border.
  slide: "bg-[var(--g2)] border-[var(--ln2)] text-[var(--t1)]",
  // Chapter markers: selection cyan highlight.
  chapter: "bg-[var(--sel-w)] border-[var(--sel-l)] text-[var(--sel)]",
  // Overlays: dark neutral with subtle text.
  overlay: "bg-[var(--g2)] border-[var(--ln2)] text-[var(--t2)]",
  // Strokes: green confirmed wash.
  stroke: "bg-[var(--good-wash)] border-[var(--good-line)] text-[var(--good)]",
  // Audio: neutral grey track.
  audio: "bg-[var(--g1)] border-[var(--ln)] text-[var(--t2)]",
};

/** A time-bounded segment on a Track — appearance alone encodes what kind of edit it is. */
export default function Block({ kind, leftPct, widthPct, selected = false, className = "", ...rest }: BlockProps) {
  return (
    <div
      {...rest}
      className={`absolute top-1 bottom-1 rounded border font-[var(--font-mono)] text-[9px] flex items-center px-1.5 overflow-hidden cursor-pointer transition-[outline] ${
        KIND_STYLES[kind]
      } ${selected ? "outline outline-2 outline-[var(--sel)]" : ""} ${className}`}
      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
    />
  );
}
