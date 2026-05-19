import { useRef, useState } from "react";
import type { BrandingConfig } from "../../types";

interface Props {
  config: BrandingConfig;
  onChange: (cfg: Partial<BrandingConfig>) => void;
}

const ANCHOR_OPTIONS: Array<{ value: BrandingConfig["watermarkAnchor"]; label: string }> = [
  { value: "top-left", label: "↖" },
  { value: "top-right", label: "↗" },
  { value: "bottom-left", label: "↙" },
  { value: "bottom-right", label: "↘" },
  { value: "center", label: "⊕" },
];

const STYLE_OPTIONS: Array<{ value: BrandingConfig["lowerThirdStyle"]; label: string }> = [
  { value: "minimal", label: "Minimal" },
  { value: "bold", label: "Bold" },
  { value: "gradient", label: "Gradient" },
];

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--color-text-3)] mb-2">
      {children}
    </p>
  );
}

export default function BrandingPanel({ config, onChange }: Props) {
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function readFile(file: File) {
    if (file && (file.type === "image/png" || file.type === "image/svg+xml" || file.type === "image/jpeg" || file.type === "image/webp")) {
      const url = URL.createObjectURL(file);
      onChange({ watermarkUrl: url });
    }
  }

  function handleWatermarkDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) readFile(file);
  }

  function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) readFile(file);
    // Reset so same file can be re-selected
    e.target.value = "";
  }

  return (
    <div className="flex flex-col gap-4 p-3 bg-[var(--color-surface-2)] rounded-xl border border-[var(--color-border)]">

      {/* Watermark section */}
      <div>
        <SectionLabel>Watermark</SectionLabel>
        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/svg+xml,image/jpeg,image/webp"
          className="hidden"
          onChange={handleFileInput}
        />
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleWatermarkDrop}
          onClick={() => !config.watermarkUrl && fileInputRef.current?.click()}
          className={`h-14 border-2 border-dashed rounded-lg flex items-center justify-center text-[11px] transition-colors ${
            dragging
              ? "border-[var(--color-accent)] bg-[var(--color-accent)]/8 text-[var(--color-accent)]"
              : config.watermarkUrl
              ? "border-[var(--color-border)] cursor-default"
              : "border-[var(--color-border)] text-[var(--color-text)]/35 cursor-pointer hover:border-[var(--color-accent)]/50 hover:text-[var(--color-accent)]/60"
          }`}
        >
          {config.watermarkUrl ? (
            <div className="flex items-center gap-2.5">
              <img src={config.watermarkUrl} alt="Watermark" className="h-7 object-contain" />
              <button
                onClick={(e) => { e.stopPropagation(); onChange({ watermarkUrl: undefined }); }}
                className="text-[10px] text-red-400/70 hover:text-red-400 transition-colors font-medium"
              >
                Remove
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                className="text-[10px] text-[var(--color-accent)]/70 hover:text-[var(--color-accent)] transition-colors font-medium"
              >
                Replace
              </button>
            </div>
          ) : (
            <span>Drop PNG/SVG/JPG or <span className="underline text-[var(--color-accent)]/70">click to browse</span></span>
          )}
        </div>

        {config.watermarkUrl && (
          <div className="mt-2.5 flex flex-col gap-2.5">
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-wider text-[var(--color-text)]/25 mb-1.5">Position</p>
              <div className="flex gap-1.5">
                {ANCHOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => onChange({ watermarkAnchor: opt.value })}
                    className={`flex-1 py-1 text-xs rounded-lg border transition-colors ${
                      config.watermarkAnchor === opt.value
                        ? "bg-[var(--color-accent)]/15 border-[var(--color-accent)]/40 text-[var(--color-accent)]"
                        : "border-[var(--color-border)] text-[var(--color-text)]/50 hover:border-[var(--color-border-strong)] hover:text-[var(--color-text)]"
                    }`}
                    title={opt.value}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-[var(--color-text)]/50">
              <span className="shrink-0">Opacity</span>
              <input
                type="range" min={10} max={100} value={Math.round(config.watermarkOpacity * 100)}
                onChange={(e) => onChange({ watermarkOpacity: Number(e.target.value) / 100 })}
                className="flex-1"
              />
              <span className="text-[10px] font-mono text-[var(--color-text)]/40 w-7 text-right shrink-0">
                {Math.round(config.watermarkOpacity * 100)}%
              </span>
            </label>
          </div>
        )}
      </div>

      {/* Lower Third section */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <SectionLabel>Lower Third</SectionLabel>
          <button
            onClick={() => onChange({ lowerThirdVisible: !config.lowerThirdVisible })}
            className={`text-[9px] px-2 py-0.5 rounded-full font-semibold uppercase tracking-wide transition-colors ${
              config.lowerThirdVisible
                ? "bg-[var(--color-accent)]/15 text-[var(--color-accent)]"
                : "bg-[var(--color-border)] text-[var(--color-text)]/30"
            }`}
          >
            {config.lowerThirdVisible ? "On" : "Off"}
          </button>
        </div>

        <div className="flex flex-col gap-2 mb-2.5">
          <input
            type="text"
            value={config.lowerThirdText ?? ""}
            onChange={(e) => onChange({ lowerThirdText: e.target.value })}
            placeholder="Name / Title"
            className="w-full bg-[var(--color-bg)] border border-[var(--color-border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--color-text)] placeholder:text-[var(--color-text)]/25 focus:outline-none focus:border-[var(--color-accent)] transition-colors"
          />
          <input
            type="text"
            value={config.lowerThirdSubtext ?? ""}
            onChange={(e) => onChange({ lowerThirdSubtext: e.target.value })}
            placeholder="Department / Institution"
            className="w-full bg-[var(--color-bg)] border border-[var(--color-border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--color-text)] placeholder:text-[var(--color-text)]/25 focus:outline-none focus:border-[var(--color-accent)] transition-colors"
          />
        </div>

        <div className="flex gap-1.5">
          {STYLE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => onChange({ lowerThirdStyle: opt.value })}
              className={`flex-1 py-1 text-[11px] rounded-lg border transition-colors ${
                config.lowerThirdStyle === opt.value
                  ? "bg-[var(--color-accent)]/15 border-[var(--color-accent)]/40 text-[var(--color-accent)] font-medium"
                  : "border-[var(--color-border)] text-[var(--color-text)]/45 hover:border-[var(--color-border-strong)] hover:text-[var(--color-text)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
