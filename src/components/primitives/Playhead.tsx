interface PlayheadProps {
  /** Position as a percentage of the timeline (0–100). */
  leftPct: number;
}

/** The vertical time cursor spanning every Track in a timeline. */
export default function Playhead({ leftPct }: PlayheadProps) {
  return (
    <div
      className="absolute top-0 bottom-0 w-[1.5px] bg-[var(--tally)] z-10 pointer-events-none"
      style={{ left: `${leftPct}%` }}
    >
      <div className="absolute -top-1 -left-[3px] w-2 h-2 border-t-[5px] border-t-[var(--tally)] border-x-[3.5px] border-x-transparent" />
    </div>
  );
}
