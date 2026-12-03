interface MeterProps {
  label: string;
  /** 0–1 normalised level */
  level: number;
  /** dB value for the numeric readout; omit to hide */
  db?: number;
  clipping?: boolean;
}

/** A horizontal audio level meter with a mono dB readout. */
export default function Meter({ label, level, db, clipping = false }: MeterProps) {
  const pct = Math.max(0, Math.min(1, level)) * 100;
  return (
    <div className="flex items-center gap-2">
      <span className="w-[50px] shrink-0 font-[var(--font-panel)] text-[10px] font-bold tracking-[0.09em] uppercase text-[var(--t2)]">
        {label}
      </span>
      <div className="relative flex-1 h-1.5 rounded-full bg-[var(--g3)] overflow-hidden">
        <div
          className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-75 ${
            clipping ? "bg-[var(--tally)]" : "bg-[var(--good)]"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {db !== undefined && (
        <span
          className={`w-11 shrink-0 text-right font-[var(--font-mono)] text-[10px] tabular-nums ${
            clipping ? "text-[var(--tally)]" : "text-[var(--t2)]"
          }`}
        >
          {db.toFixed(1)}
        </span>
      )}
    </div>
  );
}
