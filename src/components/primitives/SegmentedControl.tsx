import Tag from "./Tag";

interface Option<T extends string> {
  value: T;
  label: string;
  title?: string;
}

interface SegmentedControlProps<T extends string> {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}

/** A single-select group of Tags with radiogroup semantics — swaps modes, not values. */
export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-0.5 p-0.5 bg-[var(--g2)] rounded border border-[var(--ln)]"
    >
      {options.map((opt) => (
        <Tag
          key={opt.value}
          on={value === opt.value}
          title={opt.title}
          aria-label={opt.label}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </Tag>
      ))}
    </div>
  );
}
