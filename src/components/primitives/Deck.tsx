import type { HTMLAttributes } from "react";

/** The control-room bar hosting tally, transport, and mode controls. */
export default function Deck({ className = "", ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={`flex items-center gap-3 px-3 h-[var(--header-h)] bg-[var(--g1)] border-b border-[var(--ln)] font-[var(--font-ui)] text-[var(--t0)] ${className}`}
    />
  );
}
