import { useRef } from "react";
import {
  useVirtualBgStore,
  PRESET_BG,
  SOLID_COLORS,
  type VBType,
  type BlurAmount,
} from "../../store/useVirtualBgStore";

/* ── Gradient thumbnail for a preset ─────────────────────────── */
function PresetThumb({
  label, colors, selected, onClick,
}: {
  id: string; label: string; colors: [string, string];
  selected: boolean; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`relative rounded-xl overflow-hidden border-2 transition-all aspect-video ${
        selected
          ? "border-[#c0c1ff] shadow-[0_0_10px_rgba(192,193,255,0.3)] scale-[1.04]"
          : "border-[#2e2e2e] hover:border-[#444444] hover:scale-[1.02]"
      }`}
      title={label}
    >
      <div
        className="w-full h-full"
        style={{ background: `linear-gradient(135deg, ${colors[0]}, ${colors[1]})` }}
      />
      <div className="absolute inset-0 flex items-end justify-start p-1.5">
        <span className="text-[8px] font-mono font-bold text-white/80 tracking-wider uppercase drop-shadow">
          {label}
        </span>
      </div>
      {selected && (
        <div className="absolute top-1.5 right-1.5 w-3.5 h-3.5 rounded-full bg-[#c0c1ff] flex items-center justify-center">
          <svg viewBox="0 0 8 8" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" className="w-2.5 h-2.5">
            <path d="M1.5 4l1.5 1.5L6.5 2" />
          </svg>
        </div>
      )}
    </button>
  );
}

/* ── Blur intensity option ────────────────────────────────────── */
function BlurOption({
  amount, label, current, onSelect,
}: {
  amount: BlurAmount; label: string; current: BlurAmount; onSelect: (a: BlurAmount) => void;
}) {
  const active = amount === current;
  return (
    <button
      onClick={() => onSelect(amount)}
      className={`flex-1 py-3 rounded-xl border text-[10px] font-mono font-bold uppercase tracking-wider transition-all ${
        active
          ? "border-[#c0c1ff]/50 bg-[#c0c1ff]/10 text-[#c0c1ff]"
          : "border-[#2e2e2e] text-[#444444] hover:border-[#444444] hover:text-[#908fa0]"
      }`}
    >
      {label}
    </button>
  );
}

/* ── Type selector pill ───────────────────────────────────────── */
function TypePill({
  id, label, icon, current, onClick,
}: {
  id: VBType; label: string; icon: string; current: VBType; onClick: () => void;
}) {
  const active = id === current;
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[10px] font-mono font-bold transition-all ${
        active
          ? "border-[#c0c1ff]/50 bg-[#c0c1ff]/12 text-[#c0c1ff]"
          : "border-[#2e2e2e] text-[#444444] hover:border-[#444444] hover:text-[#908fa0]"
      }`}
    >
      <span className="material-symbols-outlined" style={{ fontSize: 13 }}>{icon}</span>
      {label}
    </button>
  );
}

export default function VirtualBackgroundPicker() {
  const {
    type, blurAmount, bgColor, presetId, customImageSrc,
    setType, setBlurAmount, setBgColor, setPresetId, setCustomImageSrc,
  } = useVirtualBgStore();

  const fileRef = useRef<HTMLInputElement>(null);

  function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const src = ev.target?.result as string;
      setCustomImageSrc(src);
      setType("custom");
    };
    reader.readAsDataURL(file);
    // Reset input so same file can be re-selected
    e.target.value = "";
  }

  return (
    <div className="mt-5 flex flex-col gap-4 animate-fadeIn">

      {/* ── Section header ── */}
      <div className="flex items-center gap-2 border-t border-[#2e2e2e] pt-5">
        <span className="material-symbols-outlined text-[#c0c1ff]" style={{ fontSize: 15 }}>auto_awesome</span>
        <p className="text-[9px] font-mono font-bold text-[#444444] uppercase tracking-[0.2em]">
          Virtual Background
        </p>
        {type !== "none" && (
          <span className="ml-auto text-[8px] font-mono text-[#10b981] bg-[#10b981]/10 border border-[#10b981]/25 px-1.5 py-0.5 rounded uppercase tracking-wider">
            Active
          </span>
        )}
      </div>

      {/* ── Type selector ── */}
      <div className="flex flex-wrap gap-1.5">
        <TypePill id="none"   label="Off"     icon="block"           current={type} onClick={() => setType("none")}   />
        <TypePill id="blur"   label="Blur"    icon="blur_on"         current={type} onClick={() => setType("blur")}   />
        <TypePill id="preset" label="Preset"  icon="gradient"        current={type} onClick={() => setType("preset")} />
        <TypePill id="color"  label="Color"   icon="palette"         current={type} onClick={() => setType("color")}  />
        <TypePill id="custom" label="Image"   icon="add_photo_alternate" current={type} onClick={() => setType("custom")} />
      </div>

      {/* ── Blur options ── */}
      {type === "blur" && (
        <div className="flex gap-2 animate-fadeIn">
          <BlurOption amount={8}  label="Soft"   current={blurAmount} onSelect={setBlurAmount} />
          <BlurOption amount={18} label="Medium" current={blurAmount} onSelect={setBlurAmount} />
          <BlurOption amount={30} label="Strong" current={blurAmount} onSelect={setBlurAmount} />
        </div>
      )}

      {/* ── Preset backgrounds ── */}
      {type === "preset" && (
        <div className="animate-fadeIn">
          <div className="grid grid-cols-5 gap-2">
            {PRESET_BG.map((p) => (
              <PresetThumb
                key={p.id}
                id={p.id}
                label={p.label}
                colors={p.colors}
                selected={presetId === p.id}
                onClick={() => setPresetId(p.id)}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── Solid color swatches ── */}
      {type === "color" && (
        <div className="flex flex-col gap-3 animate-fadeIn">
          <div className="flex gap-2 flex-wrap">
            {SOLID_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setBgColor(c)}
                className={`w-8 h-8 rounded-full border-2 transition-all shrink-0 ${
                  bgColor === c
                    ? "border-[#c0c1ff] scale-110 shadow-[0_0_8px_rgba(192,193,255,0.4)]"
                    : "border-[#2e2e2e] hover:border-[#444444] hover:scale-105"
                }`}
                style={{ background: c }}
                title={c}
              />
            ))}
          </div>
          {/* Custom hex input */}
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md border border-[#2e2e2e] shrink-0" style={{ background: bgColor }} />
            <input
              type="text"
              value={bgColor}
              maxLength={7}
              onChange={(e) => {
                const v = e.target.value;
                if (/^#[0-9a-fA-F]{0,6}$/.test(v)) setBgColor(v);
              }}
              className="flex-1 bg-[#1c1c1c] border border-[#2e2e2e] rounded-lg px-3 py-1.5 text-[11px] font-mono text-[#dae2fd] focus:border-[#c0c1ff]/50 focus:outline-none transition-colors"
              placeholder="#000000"
            />
            <input
              type="color"
              value={bgColor}
              onChange={(e) => setBgColor(e.target.value)}
              className="w-8 h-8 rounded-lg border border-[#2e2e2e] bg-[#1c1c1c] cursor-pointer p-0.5"
            />
          </div>
        </div>
      )}

      {/* ── Custom image upload ── */}
      {type === "custom" && (
        <div className="flex flex-col gap-3 animate-fadeIn">
          {/* Preview of uploaded image */}
          {customImageSrc ? (
            <div className="relative rounded-xl overflow-hidden border border-[#2e2e2e] aspect-video">
              <img src={customImageSrc} alt="custom bg" className="w-full h-full object-cover" />
              <button
                onClick={() => { setCustomImageSrc(null); }}
                className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/60 border border-white/20 flex items-center justify-center hover:bg-black/80 transition-colors"
                title="Remove image"
              >
                <span className="material-symbols-outlined text-white" style={{ fontSize: 12 }}>close</span>
              </button>
            </div>
          ) : (
            <div
              onClick={() => fileRef.current?.click()}
              className="border-2 border-dashed border-[#2e2e2e] hover:border-[#444444] rounded-xl aspect-video flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors group"
            >
              <span className="material-symbols-outlined text-[#444444] group-hover:text-[#908fa0] transition-colors" style={{ fontSize: 28 }}>
                add_photo_alternate
              </span>
              <span className="text-[10px] font-mono text-[#444444] group-hover:text-[#908fa0] transition-colors">
                Click to upload image
              </span>
              <span className="text-[9px] font-mono text-[#2e2e2e]">JPG, PNG, WEBP</span>
            </div>
          )}

          <button
            onClick={() => fileRef.current?.click()}
            className="flex items-center justify-center gap-2 py-2.5 rounded-xl border border-[#c0c1ff]/30 bg-[#c0c1ff]/8 text-[#c0c1ff] text-[10px] font-mono font-bold uppercase tracking-wider hover:bg-[#c0c1ff]/15 transition-all"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>upload</span>
            {customImageSrc ? "Replace Image" : "Upload Image"}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleImageUpload}
          />
        </div>
      )}

      {/* ── Hint for first-time load ── */}
      {type !== "none" && (
        <p className="text-[9px] font-mono text-[#444444] leading-relaxed">
          Requires internet on first use to download the AI model (~8 MB, cached after).
        </p>
      )}
    </div>
  );
}
