interface Step {
  label: string;
}

interface StepBarProps {
  steps: Step[];
  /** Index of the current step. Steps before it read as done, after as pending. */
  current: number;
  onStepClick?: (index: number) => void;
  className?: string;
}

/** A wizard progress indicator — used by the Studio Setup pre-flight. */
export default function StepBar({ steps, current, onStepClick, className = "" }: StepBarProps) {
  return (
    <ol
      className={`flex items-center w-full bg-[var(--g1)] border-b border-[var(--ln)] ${className}`}
      aria-label="Setup steps"
    >
      {steps.map((step, i) => {
        const status = i < current ? "done" : i === current ? "now" : "pending";
        const clickable = onStepClick && i <= current;
        return (
          <li
            key={step.label}
            onClick={() => clickable && onStepClick(i)}
            className={`flex-1 flex items-center gap-2 px-3 py-2.5 border-r border-[var(--ln)] last:border-r-0 select-none transition-colors ${
              clickable ? "cursor-pointer hover:bg-[var(--g2)]" : ""
            }`}
          >
            <span
              className={`flex items-center justify-center w-5 h-5 rounded-full border font-[var(--font-mono)] text-[9px] font-bold shrink-0 ${
                status === "done"
                  ? "bg-[var(--good-wash)] border-[var(--good-line)] text-[var(--good)]"
                  : status === "now"
                    ? "bg-[var(--sel)] border-[var(--sel)] text-[var(--on-sel)]"
                    : "bg-[var(--g3)] border-[var(--ln2)] text-[var(--t3)]"
              }`}
            >
              {status === "done" ? "✓" : i + 1}
            </span>
            <span
              className={`font-[var(--font-panel)] text-[12px] font-bold tracking-[0.09em] uppercase truncate ${
                status === "pending" ? "text-[var(--t3)]" : status === "now" ? "text-[var(--t0)]" : "text-[var(--t1)]"
              }`}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

