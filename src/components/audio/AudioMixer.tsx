import { useState, useEffect, useRef } from "react";

interface Channel {
  id: string;
  name: string;
  gain: string;
  fader: number;
  muted: boolean;
  soloed: boolean;
  base: number;
  levelL: number;
  levelR: number;
}

const INIT_CHANNELS: Channel[] = [
  { id: "mic",    name: "Mic (Rode)",    gain: "+2.5", fader: 0.72, muted: false, soloed: false, base: 0.78, levelL: 0.78, levelR: 0.74 },
  { id: "system", name: "System Aud...", gain: "-6.0", fader: 0.56, muted: false, soloed: false, base: 0.52, levelL: 0.52, levelR: 0.49 },
];

const SEG = 22;
const MASTER_SCALE = ["+6", "0", "-12", "-24", "-48", "-60"];

function clamp(v: number) { return Math.max(0, Math.min(1, v)); }

function segColor(i: number): string {
  if (i >= SEG - 3) return "#ef4444";
  if (i >= SEG - 7) return "#fbbf24";
  return "#22c55e";
}

function VUBars({ levelL, levelR, tall }: { levelL: number; levelR: number; tall?: boolean }) {
  const aL = Math.round(levelL * SEG);
  const aR = Math.round(levelR * SEG);
  const h = tall ? 8 : 5;
  return (
    <div className="flex gap-[2px] h-full w-full">
      {[aL, aR].map((active, bi) => (
        <div key={bi} className="flex-1 flex flex-col-reverse gap-[2px]">
          {Array.from({ length: SEG }).map((_, i) => (
            <div
              key={i}
              style={{
                height: h,
                borderRadius: 1,
                backgroundColor: i < active ? segColor(i) : "#111827",
                flexShrink: 0,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function VerticalFader({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  function calcVal(clientY: number) {
    if (!trackRef.current) return value;
    const { top, height } = trackRef.current.getBoundingClientRect();
    return clamp(1 - (clientY - top) / height);
  }

  function onMouseDown(e: React.MouseEvent) {
    dragging.current = true;
    onChange(calcVal(e.clientY));
    const onMove = (ev: MouseEvent) => { if (dragging.current) onChange(calcVal(ev.clientY)); };
    const onUp   = () => {
      dragging.current = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    e.preventDefault();
  }

  const handlePct = (1 - value) * 80;

  return (
    <div
      ref={trackRef}
      onMouseDown={onMouseDown}
      className="relative rounded cursor-pointer select-none bg-[#161616]"
      style={{ width: 22, height: "100%" }}
    >
      {/* Unity line */}
      <div className="absolute left-0 right-0 border-t border-[#444444]/40" style={{ top: "22%" }} />
      {/* Handle */}
      <div
        className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center justify-center gap-[3px] cursor-grab select-none"
        style={{
          top: `${handlePct}%`,
          width: 22,
          height: 26,
          background: "#2e2e2e",
          border: "1px solid #444444",
          borderRadius: 3,
        }}
      >
        <div style={{ width: 11, height: 1, background: "#6b7280" }} />
        <div style={{ width: 11, height: 1, background: "#6b7280" }} />
        <div style={{ width: 11, height: 1, background: "#6b7280" }} />
      </div>
    </div>
  );
}

function HorizFader({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  function calcVal(clientX: number) {
    if (!trackRef.current) return value;
    const { left, width } = trackRef.current.getBoundingClientRect();
    return clamp((clientX - left) / width);
  }

  function onMouseDown(e: React.MouseEvent) {
    dragging.current = true;
    onChange(calcVal(e.clientX));
    const onMove = (ev: MouseEvent) => { if (dragging.current) onChange(calcVal(ev.clientX)); };
    const onUp   = () => {
      dragging.current = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    e.preventDefault();
  }

  return (
    <div
      ref={trackRef}
      onMouseDown={onMouseDown}
      className="relative h-5 rounded cursor-pointer select-none bg-[#161616] w-full"
    >
      <div
        className="absolute top-1/2 -translate-y-1/2 flex flex-row items-center justify-center gap-[3px] cursor-grab"
        style={{
          left: `${value * 76}%`,
          width: 34,
          height: 18,
          background: "#2e2e2e",
          border: "1px solid #444444",
          borderRadius: 3,
        }}
      >
        <div style={{ width: 1, height: 10, background: "#6b7280" }} />
        <div style={{ width: 1, height: 10, background: "#6b7280" }} />
        <div style={{ width: 1, height: 10, background: "#6b7280" }} />
      </div>
    </div>
  );
}

function ChannelStrip({ ch, onUpdate }: { ch: Channel; onUpdate: (id: string, p: Partial<Channel>) => void }) {
  return (
    <div className="flex flex-col gap-2 min-w-[120px] max-w-[160px] flex-1">
      {/* Name */}
      <div className="bg-[#121212] border border-[#2e2e2e] rounded-lg px-3 py-2">
        <span className="text-[11px] font-mono text-[#dae2fd] truncate block">{ch.name}</span>
      </div>

      {/* Gain pill */}
      <div className="flex justify-center">
        <span className="text-[11px] font-mono text-[#dae2fd] bg-[#121212] border border-[#2e2e2e] rounded px-3 py-0.5">
          {ch.gain}
        </span>
      </div>

      {/* VU + Fader */}
      <div className="flex gap-2 min-h-0" style={{ height: 180 }}>
        <div className="flex-1 min-w-0">
          <VUBars levelL={ch.levelL} levelR={ch.levelR} />
        </div>
        <VerticalFader value={ch.fader} onChange={(v) => onUpdate(ch.id, { fader: v })} />
      </div>

      {/* MUTE */}
      <button
        onClick={() => onUpdate(ch.id, { muted: !ch.muted })}
        className={`py-1.5 rounded border text-[10px] font-bold font-mono uppercase tracking-widest transition-all ${
          ch.muted
            ? "bg-[#ff516a]/20 border-[#ff516a]/50 text-[#ff516a]"
            : "border-[#2e2e2e] text-[#444444] hover:text-[#908fa0]"
        }`}
      >
        MUTE
      </button>

      {/* SOLO */}
      <button
        onClick={() => onUpdate(ch.id, { soloed: !ch.soloed })}
        className={`py-1.5 rounded border text-[10px] font-bold font-mono uppercase tracking-widest transition-all ${
          ch.soloed
            ? "bg-[#c0c1ff]/20 border-[#c0c1ff]/50 text-[#c0c1ff]"
            : "border-[#2e2e2e] text-[#444444] hover:text-[#908fa0]"
        }`}
      >
        SOLO
      </button>
    </div>
  );
}

export default function AudioMixer() {
  const [channels, setChannels]       = useState<Channel[]>(INIT_CHANNELS);
  const [masterFader, setMasterFader] = useState(0.72);
  const [masterL, setMasterL]         = useState(0.83);
  const [masterR, setMasterR]         = useState(0.80);
  const [monitorLevel, setMonitorLevel] = useState(0.75);

  // Animated levels
  useEffect(() => {
    const id = setInterval(() => {
      setChannels((prev) =>
        prev.map((ch) => ({
          ...ch,
          levelL: ch.muted ? 0 : clamp(ch.base + (Math.random() - 0.5) * 0.18),
          levelR: ch.muted ? 0 : clamp(ch.base * 0.94 + (Math.random() - 0.5) * 0.16),
        }))
      );
      setMasterL(clamp(0.83 + (Math.random() - 0.5) * 0.12));
      setMasterR(clamp(0.80 + (Math.random() - 0.5) * 0.12));
    }, 90);
    return () => clearInterval(id);
  }, []);

  function updateChannel(id: string, patch: Partial<Channel>) {
    setChannels((prev) => prev.map((ch) => (ch.id === id ? { ...ch, ...patch } : ch)));
  }

  const masterPeak = -0.5;

  return (
    <div className="flex flex-col h-full bg-[#0d0d0d]">

      {/* ── Main area ── */}
      <div className="flex-1 flex gap-4 p-5 min-h-0 overflow-hidden">

        {/* INPUT CHANNELS */}
        <div className="flex-1 bg-[#161616] border border-[#2e2e2e] rounded-xl overflow-hidden flex flex-col min-h-0">
          <div className="flex items-center gap-2 px-4 py-3 border-b border-[#2e2e2e] shrink-0">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="w-3.5 h-3.5 text-[#444444]">
              <rect x="1" y="4" width="3" height="9" rx="1"/><rect x="6" y="6" width="3" height="7" rx="1"/><rect x="11" y="2" width="3" height="11" rx="1"/>
            </svg>
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#444444]">Input Channels</span>
          </div>

          <div className="flex-1 flex gap-5 px-5 py-4 overflow-x-auto min-h-0">
            {channels.map((ch) => (
              <ChannelStrip key={ch.id} ch={ch} onUpdate={updateChannel} />
            ))}

            {/* Add channel */}
            <div className="flex items-center justify-center px-3">
              <button className="w-10 h-10 rounded-full border border-[#2e2e2e] text-[#2e2e2e] hover:text-[#908fa0] hover:border-[#444444] transition-all text-xl font-light flex items-center justify-center">
                +
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT PANEL */}
        <div className="flex flex-col gap-4 w-[210px] shrink-0 min-h-0">

          {/* MASTER BUS */}
          <div className="flex-1 bg-[#161616] border border-[#2e2e2e] rounded-xl overflow-hidden flex flex-col min-h-0">
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#2e2e2e] shrink-0">
              <div className="flex items-center gap-2">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="w-3.5 h-3.5 text-[#444444]">
                  <path d="M8 1v14M5 4v8M2 7v2M11 3v10M14 6v4"/>
                </svg>
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#444444]">Master Bus</span>
              </div>
              <span className="text-[9px] font-mono font-bold text-[#908fa0] bg-[#121212] border border-[#2e2e2e] px-1.5 py-0.5 rounded">
                {masterPeak.toFixed(1)} DBFS PEAK
              </span>
            </div>

            <div className="flex-1 flex px-3 py-3 gap-2 min-h-0">
              {/* dB Scale */}
              <div className="flex flex-col justify-between text-right shrink-0 py-0.5">
                {MASTER_SCALE.map((s) => (
                  <span key={s} className="text-[9px] font-mono text-[#444444] leading-none">{s}</span>
                ))}
              </div>

              {/* Stereo meter */}
              <div className="flex-1 min-h-0">
                <VUBars levelL={masterL} levelR={masterR} tall />
              </div>
            </div>

            {/* Master fader */}
            <div className="px-3 pb-3 shrink-0">
              <HorizFader value={masterFader} onChange={setMasterFader} />
            </div>
          </div>

          {/* MONITORING */}
          <div className="bg-[#161616] border border-[#2e2e2e] rounded-xl overflow-hidden shrink-0">
            <div className="flex items-center gap-2 px-3 py-2.5 border-b border-[#2e2e2e]">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="w-3.5 h-3.5 text-[#444444]">
                <circle cx="8" cy="8" r="3"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.2 3.2l1.4 1.4M11.4 11.4l1.4 1.4M3.2 12.8l1.4-1.4M11.4 4.6l1.4-1.4"/>
              </svg>
              <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#444444]">Monitoring</span>
            </div>

            <div className="px-3 py-3 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#908fa0] font-mono">Level</span>
                <span className="text-[11px] font-mono text-[#dae2fd]">{Math.round(monitorLevel * 100)}%</span>
              </div>
              <div className="h-1.5 bg-[#121212] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#22c55e] rounded-full transition-none cursor-pointer"
                  style={{ width: `${monitorLevel * 100}%` }}
                />
              </div>
              <input
                type="range" min={0} max={100} value={Math.round(monitorLevel * 100)}
                onChange={(e) => setMonitorLevel(Number(e.target.value) / 100)}
                className="w-full h-1 opacity-0 cursor-pointer -mt-5"
              />
              <div className="flex justify-end">
                <div className="flex flex-col items-center gap-1">
                  <button className="w-9 h-9 bg-[#121212] border border-[#2e2e2e] rounded-lg flex items-center justify-center text-[#444444] hover:text-[#908fa0] hover:border-[#444444] transition-colors">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                      <path d="M11.5 2.5l2 2-6.5 6.5L4.5 11.5 5 9z"/>
                    </svg>
                  </button>
                  <span className="text-[9px] font-mono text-[#444444] uppercase tracking-widest">MIX</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Status footer ── */}
      <div className="h-10 bg-[#161616] border-t border-[#2e2e2e] flex items-center px-5 gap-5 shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-[9px] font-mono text-[#444444] uppercase tracking-wider">Sample Rate</span>
          <span className="text-[10px] font-mono text-[#908fa0]">48.0 kHz</span>
        </div>
        <div className="w-px h-3 bg-[#2e2e2e]" />
        <div className="flex items-center gap-2">
          <span className="text-[9px] font-mono text-[#444444] uppercase tracking-wider">Buffer Size</span>
          <span className="text-[10px] font-mono text-[#908fa0]">256 Samples</span>
        </div>
        <div className="flex-1" />
        <div className="flex items-center gap-1.5">
          <div className="w-1.5 h-1.5 rounded-full bg-[#22c55e]" />
          <span className="text-[10px] font-mono text-[#444444]">Engine Active (Lat: 5.3ms)</span>
        </div>
      </div>
    </div>
  );
}
