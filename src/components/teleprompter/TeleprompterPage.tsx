import { useState, useEffect, useRef } from "react";
import { useCaptions } from "../../store/useCaptions";
import type { TeleprompterConfig } from "../../types";

export default function TeleprompterPage() {
  const { teleprompter, setTeleprompter } = useCaptions();
  
  // Track initial state when the dashboard is loaded to support full Discard protocol
  const initialConfigRef = useRef<TeleprompterConfig>({ ...teleprompter });

  // Local state for full "Apply / Discard" workflow matching the UI
  const [localConfig, setLocalConfig] = useState<TeleprompterConfig>({ ...teleprompter });
  const [isSaved, setIsSaved] = useState(false);

  // Sync state if store updates externally
  useEffect(() => {
    setLocalConfig({ ...teleprompter });
  }, [teleprompter]);

  // Auto-reset saved confirmation state
  useEffect(() => {
    if (isSaved) {
      const t = setTimeout(() => setIsSaved(false), 2000);
      return () => clearTimeout(t);
    }
  }, [isSaved]);

  const updateField = <K extends keyof TeleprompterConfig>(key: K, value: TeleprompterConfig[K]) => {
    setLocalConfig((prev) => ({ ...prev, [key]: value }));
    setTeleprompter({ [key]: value });
  };

  const handleApply = () => {
    initialConfigRef.current = { ...localConfig };
    setTeleprompter(localConfig);
    try {
      localStorage.setItem("educast_teleprompter_config", JSON.stringify(localConfig));
      setIsSaved(true);
    } catch (e) {
      console.error("Failed to save teleprompter settings", e);
    }
  };

  const handleDiscard = () => {
    setLocalConfig({ ...initialConfigRef.current });
    setTeleprompter(initialConfigRef.current);
  };

  // Color options for the cue highlight
  const cueColors = [
    { id: "purple", value: "#6366f1" },
    { id: "red", value: "#ff516a" },
    { id: "green", value: "#10b981" },
    { id: "yellow", value: "#fbbf24" },
  ];

  return (
    <div className="flex-1 flex flex-col bg-[#0d0d0d] text-[#dae2fd] overflow-y-auto p-8 animate-fadeIn">
      
      {/* ── MAIN CONFIG GRID ── */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-6 min-h-0">
        
        {/* LEFT COLUMN: Script Display Settings */}
        <div className="flex flex-col gap-6">
          
          {/* Script Display Card */}
          <div className="bg-[#1c1c1c] rounded-2xl border border-[#c0c1ff]/10 p-6 shadow-xl flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <span className="material-symbols-outlined text-[#6366f1]" style={{ fontSize: 22 }}>format_size</span>
              <h3 className="text-[15px] font-bold tracking-wide">Script Display</h3>
            </div>

            {/* Font Family Selection */}
            <div className="flex flex-col gap-2">
              <span className="text-[10px] font-mono font-bold text-[#444444] uppercase tracking-wider">FONT FAMILY</span>
              <div className="flex bg-[#0d0d0d] p-1 rounded-xl border border-[#444444]/25">
                {(["sans", "serif", "mono"] as const).map((font) => (
                  <button
                    key={font}
                    onClick={() => updateField("fontFamily", font)}
                    className={`flex-1 py-2 text-xs font-mono font-semibold uppercase rounded-lg transition-all ${
                      (localConfig.fontFamily ?? "sans") === font
                        ? "bg-[#6366f1] text-white shadow-md shadow-[#6366f1]/25"
                        : "text-[#908fa0] hover:text-[#dae2fd]"
                    }`}
                  >
                    {font === "sans" ? "Sans" : font === "serif" ? "Serif" : "Mono"}
                  </button>
                ))}
              </div>
            </div>

            {/* Font Size Slider */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[10px] font-mono font-bold">
                <span className="text-[#444444] uppercase tracking-wider">FONT SIZE</span>
                <span className="text-[#6366f1] text-[12px]">{localConfig.fontSize}pt</span>
              </div>
              <input
                type="range"
                min={14}
                max={48}
                value={localConfig.fontSize}
                onChange={(e) => updateField("fontSize", Number(e.target.value))}
                className="w-full accent-[#6366f1] cursor-pointer"
              />
            </div>

            {/* Line Spacing & Alignment Dual Rows */}
            <div className="grid grid-cols-2 gap-4">
              
              {/* Line Spacing */}
              <div className="flex flex-col gap-2">
                <span className="text-[10px] font-mono font-bold text-[#444444] uppercase tracking-wider">LINE SPACING</span>
                <div className="relative">
                  <select
                    value={localConfig.lineSpacing ?? "normal"}
                    onChange={(e) => updateField("lineSpacing", e.target.value as any)}
                    className="w-full bg-[#0d0d0d] border border-[#444444]/25 hover:border-[#6366f1]/35 rounded-xl px-3 py-2 text-xs text-[#c7c4d7] focus:outline-none focus:border-[#6366f1]/50 cursor-pointer transition-colors appearance-none"
                    aria-label="Select line spacing"
                  >
                    <option value="normal">Normal</option>
                    <option value="loose">Loose</option>
                    <option value="double">Double</option>
                  </select>
                  <span className="material-symbols-outlined absolute right-3 top-2 text-[#908fa0] pointer-events-none text-[16px]">expand_more</span>
                </div>
              </div>

              {/* Text Alignment */}
              <div className="flex flex-col gap-2">
                <span className="text-[10px] font-mono font-bold text-[#444444] uppercase tracking-wider">TEXT ALIGNMENT</span>
                <div className="flex bg-[#0d0d0d] p-1 rounded-xl border border-[#444444]/25">
                  {(["left", "center"] as const).map((align) => (
                    <button
                      key={align}
                      onClick={() => updateField("alignment", align)}
                      className={`flex-1 py-1.5 flex items-center justify-center rounded-lg transition-all ${
                        (localConfig.alignment ?? "center") === align
                          ? "bg-[#6366f1]/20 text-[#6366f1] border border-[#6366f1]/30 font-semibold"
                          : "text-[#908fa0] hover:text-[#dae2fd] border border-transparent"
                      }`}
                      aria-label={`${align} align`}
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        {align === "left" ? "format_align_left" : "format_align_center"}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

            </div>

          </div>

          {/* Output Mirroring Card */}
          <div className="bg-[#1c1c1c] rounded-2xl border border-[#c0c1ff]/10 p-6 shadow-xl flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <span className="material-symbols-outlined text-[#6366f1]" style={{ fontSize: 22 }}>flip</span>
              <h3 className="text-[15px] font-bold tracking-wide">Output Mirroring</h3>
            </div>

            <div className="flex items-center gap-6">
              <div className="flex-1 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-[#dae2fd]">Horizontal Flip (Mirror Mode)</span>
                    <span className="text-[10px] text-[#908fa0] mt-1">Required for physical teleprompter beam-splitter glass.</span>
                  </div>
                  
                  {/* Switch Toggle */}
                  <button
                    onClick={() => updateField("mirrored", !localConfig.mirrored)}
                    className={`w-10 h-6 rounded-full p-1 transition-colors duration-300 focus:outline-none shrink-0 flex items-center ${
                      localConfig.mirrored ? "bg-[#6366f1]" : "bg-[#2e2e2e]"
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-white shadow-md transition-transform duration-300 ${
                        localConfig.mirrored ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Preview Image Block */}
              <div className="w-[140px] h-[85px] bg-[#0d0d0d] rounded-xl border border-[#444444]/25 flex items-center justify-center relative overflow-hidden shadow-inner shrink-0 group">
                <div className={`absolute inset-0 flex flex-col items-center justify-center p-2 transition-all ${
                  localConfig.mirrored ? "scale-x-[-1]" : ""
                }`}>
                  <span className="material-symbols-outlined text-[#c0c1ff]/20 text-[32px] absolute">videocam</span>
                  <span className="text-[8px] font-mono font-bold tracking-widest text-[#6366f1] bg-[#6366f1]/15 px-2 py-0.5 rounded border border-[#6366f1]/30 z-10">
                    PREVIEW
                  </span>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* RIGHT COLUMN: Reading Aids & Smart Pause */}
        <div className="flex flex-col gap-6">

          {/* Reading Aids Card */}
          <div className="bg-[#1c1c1c] rounded-2xl border border-[#c0c1ff]/10 p-6 shadow-xl flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <span className="material-symbols-outlined text-[#6366f1]" style={{ fontSize: 22 }}>visibility</span>
              <h3 className="text-[15px] font-bold tracking-wide">Reading Aids</h3>
            </div>

            {/* Toggles */}
            <div className="flex flex-col gap-4">
              
              {/* Focus Highlight */}
              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-[#dae2fd]">Center Focus Highlight</span>
                  <span className="text-[10px] text-[#908fa0] mt-0.5">Active line high-contrast mode</span>
                </div>
                <button
                  onClick={() => updateField("centerFocusHighlight", !localConfig.centerFocusHighlight)}
                  className={`w-10 h-6 rounded-full p-1 transition-colors duration-300 focus:outline-none shrink-0 flex items-center ${
                    localConfig.centerFocusHighlight ? "bg-[#6366f1]" : "bg-[#2e2e2e]"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white shadow-md transition-transform duration-300 ${
                      localConfig.centerFocusHighlight ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Margin Guide */}
              <div className="flex items-center justify-between border-t border-[#444444]/15 pt-3.5">
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-[#dae2fd]">Reading Margin Guide</span>
                  <span className="text-[10px] text-[#908fa0] mt-0.5">Lateral eye-line indicators</span>
                </div>
                <button
                  onClick={() => updateField("readingMarginGuide", !localConfig.readingMarginGuide)}
                  className={`w-10 h-6 rounded-full p-1 transition-colors duration-300 focus:outline-none shrink-0 flex items-center ${
                    localConfig.readingMarginGuide ? "bg-[#6366f1]" : "bg-[#2e2e2e]"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white shadow-md transition-transform duration-300 ${
                      localConfig.readingMarginGuide ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

            </div>

            {/* Reading Cue Color selection */}
            <div className="flex flex-col gap-2 pt-2 border-t border-[#444444]/15">
              <span className="text-[10px] font-mono font-bold text-[#444444] uppercase tracking-wider">READING CUE COLOR</span>
              <div className="flex items-center gap-3">
                {cueColors.map((color) => (
                  <button
                    key={color.id}
                    onClick={() => updateField("readingCueColor", color.value)}
                    className={`w-8 h-8 rounded-full border transition-all duration-300 relative shrink-0 ${
                      (localConfig.readingCueColor ?? "#6366f1") === color.value
                        ? "border-[#dae2fd] scale-110 shadow-lg shadow-black/40"
                        : "border-transparent hover:scale-105"
                    }`}
                    style={{ backgroundColor: color.value }}
                    aria-label={`Select ${color.id} focus color`}
                  >
                    {(localConfig.readingCueColor ?? "#6366f1") === color.value && (
                      <span className="absolute inset-0 flex items-center justify-center text-white material-symbols-outlined text-[14px]">done</span>
                    )}
                  </button>
                ))}
                
                {/* Plus pill */}
                <button className="w-8 h-8 rounded-full border border-dashed border-[#444444] hover:border-[#dae2fd]/50 flex items-center justify-center text-[#908fa0] hover:text-[#dae2fd] transition-colors shrink-0">
                  <span className="material-symbols-outlined text-[16px]">add</span>
                </button>
              </div>
            </div>

          </div>

          {/* Voice-Follow Card */}
          <div className="bg-[#1c1c1c] rounded-2xl border border-[#c0c1ff]/10 p-6 shadow-xl flex flex-col gap-5 relative overflow-hidden group">
            
            {/* Background spotlight overlay */}
            <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-br from-[#6366f1]/10 to-transparent blur-xl pointer-events-none" />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="material-symbols-outlined text-[#6366f1]" style={{ fontSize: 22 }}>record_voice_over</span>
                <h3 className="text-[15px] font-bold tracking-wide">Voice-Follow (Smart Pause)</h3>
              </div>
              <span className="text-[8px] font-mono font-bold tracking-wider text-[#6366f1] bg-[#6366f1]/15 px-2 py-0.5 rounded border border-[#6366f1]/30">
                PRO FEATURE
              </span>
            </div>

            {/* Auto pause */}
            <div className="flex items-center justify-between bg-[#0d0d0d]/40 p-3 rounded-xl border border-[#444444]/15">
              <div className="flex flex-col max-w-[70%]">
                <span className="text-xs font-semibold text-[#dae2fd]">Auto-Pause Protocol</span>
                <span className="text-[10px] text-[#908fa0] mt-1 leading-normal">
                  Stops scrolling during natural speech gaps or audience interaction.
                </span>
              </div>
              
              <button
                onClick={() => updateField("autoPause", !localConfig.autoPause)}
                className={`w-10 h-6 rounded-full p-1 transition-colors duration-300 focus:outline-none shrink-0 flex items-center ${
                  localConfig.autoPause ? "bg-[#6366f1]" : "bg-[#2e2e2e]"
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white shadow-md transition-transform duration-300 ${
                    localConfig.autoPause ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* Sensitivity */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#444444] uppercase tracking-wider font-bold">SENSITIVITY</span>
                <span className="text-[#dae2fd] font-semibold">
                  {(() => {
                    const s = localConfig.sensitivity ?? 7;
                    if (s <= 3) return `Relaxed (${s}/10)`;
                    if (s <= 7) return `Balanced (${s}/10)`;
                    return `Aggressive (${s}/10)`;
                  })()}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={localConfig.sensitivity ?? 7}
                onChange={(e) => updateField("sensitivity", Number(e.target.value))}
                className="w-full accent-[#6366f1] cursor-pointer"
                style={{ opacity: 1.0 }}
              />
              <div className="flex justify-between text-[8px] font-mono text-[#444444] tracking-wider uppercase mt-0.5">
                <span>RELAXED</span>
                <span>AGGRESSIVE</span>
              </div>
            </div>

            {/* Pause threshold */}
            <div className="flex flex-col gap-1.5 pt-2 border-t border-[#444444]/10">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#444444] uppercase tracking-wider font-bold">PAUSE THRESHOLD</span>
                <span className="text-[#dae2fd] font-semibold">{(localConfig.pauseThreshold ?? 1.2).toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={3.0}
                step={0.1}
                value={localConfig.pauseThreshold ?? 1.2}
                onChange={(e) => updateField("pauseThreshold", Number(e.target.value))}
                className="w-full accent-[#6366f1] cursor-pointer"
                style={{ opacity: 1.0 }}
              />
              <div className="flex justify-between text-[8px] font-mono text-[#444444] tracking-wider uppercase mt-0.5">
                <span>INSTANT</span>
                <span>EXTENDED</span>
              </div>
            </div>

          </div>

        </div>

      </div>

      {/* ── FOOTER DOCK ACTION DRAWER ── */}
      <div className="h-16 mt-8 flex items-center justify-between border-t border-[#c0c1ff]/10 pt-4 shrink-0">
        
        {/* Storage Bar Indicator */}
        <div className="flex flex-col gap-1.5 w-60">
          <div className="flex justify-between text-[9px] font-mono text-[#444444] uppercase font-bold tracking-wider">
            <span>DISK STORAGE RESERVES</span>
            <span>82%</span>
          </div>
          <div className="h-1 bg-[#252525] rounded-full overflow-hidden p-[0.5px] border border-[#444444]/15">
            <div className="h-full bg-gradient-to-r from-[#6366f1] to-[#06b6d4] rounded-full" style={{ width: "82%" }} />
          </div>
        </div>

        {/* Buttons */}
        <div className="flex items-center gap-4">
          <button
            onClick={handleDiscard}
            className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#908fa0] hover:text-[#dae2fd] transition-colors"
          >
            Discard Changes
          </button>
          
          <button
            onClick={handleApply}
            className={`flex items-center gap-1.5 text-[11px] font-bold font-mono uppercase tracking-widest px-6 py-2.5 rounded-xl transition-all border ${
              isSaved
                ? "bg-[#10b981] border-[#10b981]/40 text-white shadow-lg shadow-[#10b981]/25"
                : "bg-[#6366f1] hover:bg-[#7c3aed] border-[#6366f1]/40 text-white shadow-lg shadow-[#6366f1]/25"
            }`}
          >
            {isSaved ? (
              <>
                <span className="material-symbols-outlined text-[14px]">done</span>
                <span>Saved!</span>
              </>
            ) : (
              <span>Apply Settings</span>
            )}
          </button>
        </div>

      </div>

    </div>
  );
}
