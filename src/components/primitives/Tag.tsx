import type { ButtonHTMLAttributes } from "react";

interface TagProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  on?: boolean;
}

/** A small selectable chip — the unit SegmentedControl and standalone toggles are built from. */
export default function Tag({ on = false, className = "", ...rest }: TagProps) {
  return (
    <button
      {...rest}
      role={rest.role ?? "radio"}
      aria-checked={rest["aria-checked"] ?? on}
      className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-[var(--font-panel)] text-[10px] font-semibold tracking-[0.04em] uppercase transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sel)] ${
        on
          ? "bg-[var(--sel-w)] border-[var(--sel-l)] text-[var(--sel)]"
          : "bg-transparent border-[var(--ln2)] text-[var(--t2)] hover:text-[var(--t0)] hover:border-[var(--ln2)]"
      } ${className}`}
    />
  );
}
