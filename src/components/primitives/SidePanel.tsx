import type { HTMLAttributes } from "react";

interface SidePanelProps extends HTMLAttributes<HTMLDivElement> {
  title?: string;
  side?: "left" | "right";
}

/** A fixed-width vertical panel docked to one side of the deck. */
export default function SidePanel({ title, side = "right", className = "", children, ...rest }: SidePanelProps) {
  return (
    <div
      {...rest}
      className={`flex flex-col h-full bg-[var(--g1)] ${
        side === "right" ? "border-l" : "border-r"
      } border-[var(--ln)] ${className}`}
    >
      {title && (
        <div className="px-3 py-2 border-b border-[var(--ln)] font-[var(--font-panel)] text-[10px] font-bold tracking-[0.09em] uppercase text-[var(--t2)]">
          {title}
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
    </div>
  );
}
