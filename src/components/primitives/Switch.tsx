import type { ButtonHTMLAttributes } from "react";

interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
  label?: string;
}

/**
 * A toggle switch styled to match the Phase 0b design system (`.sw` / `.sw.on`).
 * Accessible with role="switch" and aria-checked.
 */
export default function Switch({
  checked,
  onCheckedChange,
  label,
  className = "",
  disabled = false,
  ...rest
}: SwitchProps) {
  return (
    <button
      {...rest}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange?.(!checked)}
      className={`relative inline-flex items-center w-[26px] h-[15px] rounded-full border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sel)] disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${
        checked
          ? "bg-[var(--good)] border-[var(--good)]"
          : "bg-[var(--g3)] border-[var(--ln2)] hover:border-[var(--t3)]"
      } ${className}`}
    >
      <span
        className={`inline-block w-[10px] h-[10px] rounded-full transition-transform ${
          checked
            ? "translate-x-[12px] bg-[var(--g0)]"
            : "translate-x-[2px] bg-[var(--t3)]"
        }`}
      />
    </button>
  );
}
