import type { HTMLAttributes } from "react";

/** The tool rail beneath Stage — camera switcher, drawing tools, live zoom. */
export default function FrameRail({ className = "", ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={`flex items-center gap-2 px-3 py-2 bg-[var(--g2)] border-t border-[var(--ln)] ${className}`}
    />
  );
}
