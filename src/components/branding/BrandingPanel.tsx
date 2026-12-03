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
    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--t3)] mb-2">
      {children}
    </p>
  );
}

export default function BrandingPanel({ config, onChange }: Props) {
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function readFile(file: File) {
    if (!(file && (file.type === "image/png" || file.type === "image/svg+xml" || file.type === "image/jpeg" || file.type === "image/webp"))) {
      return;
    }
    const url = URL.createObjectURL(file);
    // In Tauri, also persist a real filesystem path — the blob: URL above is
    // only good for the <img> preview below. Both the libobs image_source
    // (obs::set_branding) and FFmpeg's watermark overlay (export.rs) need a
    // real path on disk.
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      try {
        const [{ writeFile }] = await Promise.all([
          import("@tauri-apps/plugin-fs"),
        ]);
        const { getOrCreateCacheDir } = await import("../../utils/cacheDir");
        const dir = await getOrCreateCacheDir();
        const ext = file.name.split(".").pop()?.toLowerCase() || "png";
        const path = `${dir}/educast_watermark.${ext}`;
        const bytes = new Uint8Array(await file.arrayBuffer());
        await writeFile(path, bytes);
        onChange({ watermarkUrl: url, watermarkPath: path });
        return;
      } catch (e) {
        console.error("Failed to persist watermark file to disk:", e);
      }
    }
    onChange({ watermarkUrl: url });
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
    <div className="flex flex-col gap-4 p-3 bg-[var(--g2)] rounded-xl border border-[var(--ln)]">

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
              ? "border-[var(--sel)] bg-[var(--sel-w)] text-[var(--sel)]"
              : config.watermarkUrl
              ? "border-[var(--ln)] cursor-default"
              : "border-[var(--ln)] text-[var(--t3)] cursor-pointer hover:border-[var(--sel-l)] hover:text-[var(--sel)]"
          }`}
        >
          {config.watermarkUrl ? (
            <div className="flex items-center gap-2.5">
              <img src={config.watermarkUrl} alt="Watermark" className="h-7 object-contain" />
              <button
                onClick={(e) => { e.stopPropagation(); onChange({ watermarkUrl: undefined, watermarkPath: undefined }); }}
                className="text-[10px] text-[var(--tally)] hover:opacity-80 transition-opacity font-medium"
              >
                Remove
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                className="text-[10px] text-[var(--sel)] hover:underline transition-colors font-medium"
              >
                Replace
              </button>
            </div>
          ) : (
            <span>Drop PNG/SVG/JPG or <span className="underline text-[var(--sel)]">click to browse</span></span>
          )}
        </div>

        {config.watermarkUrl && (
          <div className="mt-2.5 flex flex-col gap-2.5">
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-wider text-[var(--t3)] mb-1.5">Position</p>
              <div className="flex gap-1.5">
                {ANCHOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => onChange({ watermarkAnchor: opt.value })}
                    className={`flex-1 py-1 text-xs rounded border transition-colors ${
                      config.watermarkAnchor === opt.value
                        ? "bg-[var(--sel-w)] border-[var(--sel-l)] text-[var(--sel)] font-semibold"
                        : "border-[var(--ln)] text-[var(--t2)] hover:border-[var(--ln2)] hover:text-[var(--t0)] bg-[var(--g3)]"
                    }`}
                    title={opt.value}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-[var(--t2)]">
              <span className="shrink-0">Opacity</span>
              <input
                type="range" min={10} max={100} value={Math.round(config.watermarkOpacity * 100)}
                onChange={(e) => onChange({ watermarkOpacity: Number(e.target.value) / 100 })}
                className="flex-1 accent-[var(--sel)]"
              />
              <span className="text-[10px] font-mono text-[var(--t3)] w-7 text-right shrink-0">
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
                ? "bg-[var(--good-wash)] text-[var(--good)] border border-[var(--good-line)]"
                : "bg-[var(--g3)] text-[var(--t3)] border border-[var(--ln2)]"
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
            className="w-full bg-[var(--g3)] border border-[var(--ln)] rounded px-2.5 py-1.5 text-xs text-[var(--t0)] placeholder:text-[var(--t3)] focus:outline-none focus:border-[var(--sel)] transition-colors"
          />
          <input
            type="text"
            value={config.lowerThirdSubtext ?? ""}
            onChange={(e) => onChange({ lowerThirdSubtext: e.target.value })}
            placeholder="Department / Institution"
            className="w-full bg-[var(--g3)] border border-[var(--ln)] rounded px-2.5 py-1.5 text-xs text-[var(--t0)] placeholder:text-[var(--t3)] focus:outline-none focus:border-[var(--sel)] transition-colors"
          />
        </div>

        <div className="flex gap-1.5">
          {STYLE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => onChange({ lowerThirdStyle: opt.value })}
              className={`flex-1 py-1 text-[11px] rounded border transition-colors ${
                config.lowerThirdStyle === opt.value
                  ? "bg-[var(--sel-w)] border-[var(--sel-l)] text-[var(--sel)] font-medium"
                  : "border-[var(--ln)] text-[var(--t2)] hover:border-[var(--ln2)] hover:text-[var(--t0)] bg-[var(--g3)]"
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
