import type { HTMLAttributes } from "react";

interface TrackProps extends HTMLAttributes<HTMLDivElement> {
  label?: string;
}

/** One horizontal row of a multi-track timeline — hosts Blocks and a Playhead. */
export default function Track({ label, className = "", children, ...rest }: TrackProps) {
  return (
    <div {...rest} className={`relative flex items-stretch h-9 border-b border-[var(--ln)] ${className}`}>
      {label && (
        <div className="w-16 shrink-0 flex items-center px-2 font-[var(--font-panel)] text-[9px] font-bold tracking-[0.09em] uppercase text-[var(--t3)] bg-[var(--g1)] border-r border-[var(--ln)]">
          {label}
        </div>
      )}
      <div className="relative flex-1 bg-[var(--g0)]">{children}</div>
    </div>
  );
}
