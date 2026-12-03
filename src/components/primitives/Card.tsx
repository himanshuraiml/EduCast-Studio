import type { HTMLAttributes } from "react";

export type CardVariant = "default" | "selected" | "good" | "armed";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  selected?: boolean;
  variant?: CardVariant;
}

const VARIANT_STYLES: Record<CardVariant, string> = {
  default: "bg-[var(--g1)] border-[var(--ln)]",
  selected: "bg-[var(--sel-w)] border-[var(--sel-l)]",
  good: "bg-[var(--good-wash)] border-[var(--good-line)] text-[var(--good)]",
  armed: "bg-[var(--armed-wash)] border-[var(--armed-line)] text-[var(--armed)]",
};

/** A bordered surface for grouping controls — the base unit of the Setup wizard and side panels. */
export default function Card({ selected = false, variant = "default", className = "", ...rest }: CardProps) {
  const activeVariant = selected ? "selected" : variant;
  return (
    <div
      {...rest}
      className={`rounded-[var(--r-lg)] border p-3 transition-colors duration-150 ${
        VARIANT_STYLES[activeVariant]
      } ${className}`}
    />
  );
}
