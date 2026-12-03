interface GutterProps {
  orientation?: "horizontal" | "vertical";
}

/** A hairline divider between deck sections. */
export default function Gutter({ orientation = "vertical" }: GutterProps) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      className={orientation === "vertical" ? "w-px self-stretch bg-[var(--ln)]" : "h-px w-full bg-[var(--ln)]"}
    />
  );
}
