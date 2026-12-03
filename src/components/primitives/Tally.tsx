interface TallyProps {
  state: "off" | "armed" | "live";
  label?: string;
}

const STATE_STYLES: Record<TallyProps["state"], string> = {
  off: "bg-[var(--g3)] text-[var(--t2)] border-[var(--ln2)]",
  armed: "bg-[var(--armed-wash)] text-[var(--armed)] border-[var(--armed-line)]",
  live: "bg-[var(--tally)] text-white border-[var(--tally)]",
};

/** On-air indicator. The only element that pulses — reserved for the live state. */
export default function Tally({ state, label }: TallyProps) {
  return (
    <div
      role="status"
      aria-label={`Recording ${state}`}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-[var(--font-panel)] text-[10px] font-bold tracking-[0.09em] uppercase transition-colors duration-150 ${STATE_STYLES[state]}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          state === "live" ? "bg-white animate-pulse" : state === "armed" ? "bg-[var(--armed)]" : "bg-[var(--t3)]"
        }`}
      />
      {label ?? (state === "live" ? "On Air" : state === "armed" ? "Armed" : "Standby")}
    </div>
  );
}
