import type { ButtonHTMLAttributes } from "react";

interface KeyProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "primary" | "stop" | "armed";
  on?: boolean;
}

const VARIANT_STYLES: Record<NonNullable<KeyProps["variant"]>, string> = {
  default: "bg-[var(--g3)] text-[var(--t1)] border-[var(--ln2)] hover:text-[var(--t0)] hover:border-[var(--sel-l)]",
  primary: "bg-[var(--sel)] text-[var(--on-sel)] border-[var(--sel)] hover:brightness-105",
  stop: "bg-[var(--tally)] text-white border-[var(--tally)] hover:brightness-105",
  armed: "bg-[var(--armed-wash)] text-[var(--armed)] border-[var(--armed-line)]",
};

/** A control-room button — the base unit every deck control is built from. */
export default function Key({ variant = "default", on = false, className = "", ...rest }: KeyProps) {
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded border font-[var(--font-ui)] text-[12px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sel)] disabled:opacity-40 disabled:pointer-events-none ${
        on ? "bg-[var(--sel-w)] border-[var(--sel-l)] text-[var(--sel)]" : VARIANT_STYLES[variant]
      } ${className}`}
    />
  );
}
