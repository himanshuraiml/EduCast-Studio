import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ipcListen } from "../../services/ipc";
import { useRecording } from "../../store/useRecording";
import { useCaptions } from "../../store/useCaptions";
import { getLastRecordingBlob } from "../../services/recording";
import {
  toYouTubeChapters,
  toWebVTT,
  toCourseraJSON,
  downloadText,
} from "../../export/chaptersExport";
import { buildSCORMPackage } from "../../export/scorm";

/** Returns true when running inside a Tauri native window */
function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Save a Blob to disk — native Tauri dialog in app, browser download otherwise */
async function saveBlobToDisk(blob: Blob, defaultName: string): Promise<boolean> {
  if (isTauri()) {
    // Dynamically import Tauri plugins only when inside Tauri to avoid invoke errors in browser
    const [{ save }, { writeFile }] = await Promise.all([
      import("@tauri-apps/plugin-dialog"),
      import("@tauri-apps/plugin-fs"),
    ]);
    const filePath = await save({
      defaultPath: defaultName,
      filters: [{ name: "Video", extensions: ["webm", "mp4"] }],
    });
    if (!filePath) return false;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    await writeFile(filePath, bytes);
    return true;
  } else {
    // Browser fallback: trigger <a download>
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  }
}

interface Props {
  open: boolean;
  onClose: () => void;
}

type EncodingProfile = "lms" | "youtube" | "web";
type ScormVersion = "1.2" | "2004";
type WatermarkAnchor = "top-left" | "top-right" | "center" | "bottom-left" | "bottom-right";

const ENCODING_PROFILES: Array<{ id: EncodingProfile; label: string; detail: string }> = [
  { id: "lms",     label: "LMS Optimized (1080p)",  detail: "H.264 • VBR • Small File Size"      },
  { id: "youtube", label: "YouTube High-Res (4K)",   detail: "HEVC • CBR • Maximum Quality"       },
  { id: "web",     label: "Web Compressed (720p)",   detail: "H.264 • Fast Start • Audio Focus"   },
];

// 3×3 grid: active positions at corners + center, null = empty spacer
const POSITION_GRID: Array<WatermarkAnchor | null> = [
  "top-left",    null,   "top-right",
  null,       "center",        null,
  "bottom-left", null, "bottom-right",
];

const SIMULATED_LOG = [
  "> Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'session_tmp.mp4':",
  "> Stream #0:0(und): Video: h264 (High), yuv420p(tv, bt709), 1920x1080 [SAR 1:1 DAR 16:9], 30 fps",
  "> Stream #0:1(und): Audio: aac (LC), 48000 Hz, stereo, fltp, 317 kb/s",
  "> frame= 4512 fps= 82 q=28.0 size= 12800kB time=00:02:30.40 bitrate= 697.1kbits/s speed=2.73x",
  "> muxing overhead: 0.12%...",
];

function Label({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#444444] mb-3">
      {children}
    </p>
  );
}

export default function ExportModal({ open, onClose }: Props) {
  const { chapters } = useRecording();
  const { lines } = useCaptions();

  const [encodingProfile, setEncodingProfile] = useState<EncodingProfile>("lms");
  const [scormEnabled, setScormEnabled]         = useState(true);
  const [scormVersion, setScormVersion]         = useState<ScormVersion>("1.2");
  const [generateCaptions, setGenerateCaptions] = useState(true);
  const [embedChapters, setEmbedChapters]       = useState(true);
  const [exportJSON, setExportJSON]             = useState(false);
  const [watermarkAnchor, setWatermarkAnchor]   = useState<WatermarkAnchor>("bottom-right");
  const [watermarkFile, setWatermarkFile]       = useState<File | null>(null);
  const [instructorName, setInstructorName]     = useState("");
  const [department, setDepartment]             = useState("");
  const [exporting, setExporting]               = useState(false);
  const [progress, setProgress]                 = useState(0);
  const [exportError, setExportError]           = useState<string | null>(null);
  const [logLines, setLogLines]                 = useState<string[]>([]);

  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const cleanups: Array<() => void> = [];
    ipcListen<number>("export://error", (code) => {
      setExporting(false);
      setExportError(`Export failed (code ${code})`);
    }).then((fn) => cleanups.push(fn));
    return () => cleanups.forEach((fn) => fn());
  }, [open]);

  // Drip-feed simulated log lines while exporting
  useEffect(() => {
    if (!exporting || logLines.length >= SIMULATED_LOG.length) return;
    const t = setTimeout(() => {
      setLogLines((prev) => [...prev, SIMULATED_LOG[prev.length]]);
    }, 700);
    return () => clearTimeout(t);
  }, [exporting, logLines]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logLines]);

  async function handleSave() {
    const blob = getLastRecordingBlob();
    if (!blob || blob.size === 0) {
      setExportError("No recording found. Record something before exporting.");
      return;
    }
    setExportError(null);
    setExporting(true);
    setProgress(0);
    setLogLines([]);

    try {
      const ts = Date.now();
      const videoFilename = `EduCast_${ts}.webm`;

      // ── 1. Save video file ──
      setProgress(20);
      const saved = await saveBlobToDisk(blob, videoFilename);
      if (!saved) { setExporting(false); return; }
      setProgress(50);

      // ── 2. Export metadata sidecar files ──
      const captionVTT = generateCaptions && lines.length > 0 ? toWebVTT(lines) : null;
      if (captionVTT)
        downloadText("captions.vtt", captionVTT, "text/vtt");
      if (embedChapters && chapters.length > 0)
        downloadText("chapters.txt", toYouTubeChapters(chapters));
      if (exportJSON)
        downloadText("session-meta.json", toCourseraJSON(chapters, lines), "application/json");
      setProgress(70);

      // ── 3. SCORM package — generate and download all files ──
      if (scormEnabled) {
        const scormFiles = buildSCORMPackage({
          title: instructorName ? `${instructorName} — EduCast Lecture` : "EduCast Lecture",
          version: scormVersion,
          videoFilename,
          chapters,
          captions: lines,
        });
        // Also embed VTT inside package
        if (captionVTT) scormFiles.set("captions.vtt", captionVTT);
        // Download each SCORM file (browser) — in Tauri a folder write would be preferred
        scormFiles.forEach((content, filename) => {
          downloadText(`scorm_${ts}/${filename}`, content);
        });
      }
      setProgress(100);

      setExporting(false);
    } catch (e: unknown) {
      console.error("Export failed:", e);
      setExportError(e instanceof Error ? e.message : "Export failed");
      setExporting(false);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file?.type === "image/png") setWatermarkFile(file);
  }

  const remaining = Math.max(0, Math.round(((100 - progress) / 100) * 165));
  const etaStr = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;

  const METADATA = [
    { label: "Generate .vtt Captions",  value: generateCaptions, set: setGenerateCaptions },
    { label: "Embed Chapter Markers",    value: embedChapters,    set: setEmbedChapters    },
    { label: "Export Session JSON",      value: exportJSON,       set: setExportJSON       },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="export-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-sm"
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 10 }}
            transition={{ type: "spring", stiffness: 400, damping: 36 }}
            className="bg-[#161616] border border-[#2e2e2e] rounded-2xl w-[1080px] max-w-[95vw] flex flex-col shadow-[0_32px_80px_rgba(0,0,0,0.65)] overflow-hidden"
          >
            {/* ── Header ── */}
            <div className="flex items-center justify-between px-7 py-5 border-b border-[#2e2e2e]">
              <h2 className="text-[12px] font-bold uppercase tracking-[0.22em] text-[#dae2fd]">
                Export Lecture
              </h2>
              <button
                onClick={onClose}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-[#444444] hover:text-[#dae2fd] hover:bg-[#2e2e2e] transition-colors"
              >
                <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="w-3 h-3">
                  <path d="M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5" />
                </svg>
              </button>
            </div>

            {/* ── Two-column body ── */}
            <div className="flex">

              {/* ── LEFT: Brand + Lower-thirds ── */}
              <div className="w-[400px] shrink-0 px-7 py-6 border-r border-[#2e2e2e] flex flex-col gap-6">

                {/* Brand Assets */}
                <div>
                  <Label>Brand Assets</Label>
                  <div
                    onDrop={handleDrop}
                    onDragOver={(e) => e.preventDefault()}
                    className="border-2 border-dashed border-[#2e2e2e] rounded-xl h-[128px] flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-[#c0c1ff]/40 hover:bg-[#c0c1ff]/[0.03] transition-all group"
                  >
                    {watermarkFile ? (
                      <>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6 text-[#c0c1ff]">
                          <path d="M9 12l2 2 4-4"/><rect x="3" y="3" width="18" height="18" rx="3"/>
                        </svg>
                        <span className="text-[11px] text-[#c0c1ff] font-mono">{watermarkFile.name}</span>
                        <button
                          onClick={() => setWatermarkFile(null)}
                          className="text-[10px] text-[#444444] hover:text-[#ff516a] transition-colors font-mono"
                        >
                          Remove
                        </button>
                      </>
                    ) : (
                      <>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" className="w-9 h-9 text-[#2e2e2e] group-hover:text-[#444444] transition-colors">
                          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                          <polyline points="14,2 14,8 20,8"/>
                          <line x1="12" y1="18" x2="12" y2="12"/>
                          <line x1="9" y1="15" x2="15" y2="15"/>
                        </svg>
                        <span className="text-[11px] text-[#444444] group-hover:text-[#908fa0] transition-colors font-mono">
                          Drag & drop watermark (PNG)
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Watermark Position */}
                <div>
                  <Label>Watermark Position</Label>
                  <div className="grid grid-cols-3 gap-2 w-[108px]">
                    {POSITION_GRID.map((pos, i) =>
                      pos ? (
                        <button
                          key={pos}
                          onClick={() => setWatermarkAnchor(pos)}
                          className={`w-8 h-8 rounded border flex items-center justify-center transition-all ${
                            watermarkAnchor === pos
                              ? "border-[#c0c1ff]/60 bg-[#c0c1ff]/15"
                              : "border-[#2e2e2e] bg-[#252525] hover:border-[#444444]/70"
                          }`}
                        >
                          {watermarkAnchor === pos && (
                            <div className="w-2 h-2 rounded-full bg-[#c0c1ff]" />
                          )}
                        </button>
                      ) : (
                        <div key={`sp-${i}`} className="w-8 h-8" />
                      )
                    )}
                  </div>
                </div>

                {/* Lower-thirds */}
                <div>
                  <Label>Lower-Thirds</Label>
                  <div className="flex flex-col gap-2">
                    <input
                      value={instructorName}
                      onChange={(e) => setInstructorName(e.target.value)}
                      placeholder="Dr. Aris Thorne"
                      className="w-full bg-[#252525] border border-[#2e2e2e] rounded-lg px-4 py-2.5 text-[12px] text-[#dae2fd] placeholder-[#2e2e2e] focus:outline-none focus:border-[#c0c1ff]/40 transition-colors font-mono"
                    />
                    <input
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="Dept. of Advanced Computing"
                      className="w-full bg-[#252525] border border-[#2e2e2e] rounded-lg px-4 py-2.5 text-[12px] text-[#dae2fd] placeholder-[#2e2e2e] focus:outline-none focus:border-[#c0c1ff]/40 transition-colors font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* ── RIGHT: Encoding + SCORM + Metadata ── */}
              <div className="flex-1 px-7 py-6 flex flex-col gap-6">

                {/* Encoding Profile */}
                <div>
                  <Label>Encoding Profile</Label>
                  <div className="flex flex-col gap-2">
                    {ENCODING_PROFILES.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setEncodingProfile(p.id)}
                        className={`flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all ${
                          encodingProfile === p.id
                            ? "bg-[#252525] border-[#c0c1ff]/35"
                            : "border-[#2e2e2e] hover:border-[#444444]/60 hover:bg-[#252525]/60"
                        }`}
                      >
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                          encodingProfile === p.id ? "border-[#c0c1ff]" : "border-[#2e2e2e]"
                        }`}>
                          {encodingProfile === p.id && (
                            <div className="w-2 h-2 rounded-full bg-[#c0c1ff]" />
                          )}
                        </div>
                        <div>
                          <div className={`text-[12px] font-semibold transition-colors ${
                            encodingProfile === p.id ? "text-[#dae2fd]" : "text-[#908fa0]"
                          }`}>
                            {p.label}
                          </div>
                          <div className="text-[10px] text-[#444444] mt-0.5 font-mono">{p.detail}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* SCORM Package */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#444444]">
                      SCORM Package
                    </span>
                    <button
                      onClick={() => setScormEnabled((v) => !v)}
                      className={`w-10 h-5 rounded-full relative transition-colors ${
                        scormEnabled ? "bg-[#c0c1ff]" : "bg-[#2e2e2e]"
                      }`}
                    >
                      <motion.div
                        animate={{ left: scormEnabled ? "22px" : "2px" }}
                        transition={{ type: "spring", stiffness: 500, damping: 40 }}
                        className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow"
                      />
                    </button>
                  </div>
                  <AnimatePresence>
                    {scormEnabled && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="flex rounded-lg overflow-hidden border border-[#2e2e2e]">
                          {(["1.2", "2004"] as ScormVersion[]).map((v) => (
                            <button
                              key={v}
                              onClick={() => setScormVersion(v)}
                              className={`flex-1 py-2 text-[11px] font-bold font-mono uppercase tracking-widest transition-all ${
                                scormVersion === v
                                  ? "bg-[#2e2e2e] text-[#dae2fd]"
                                  : "text-[#444444] hover:text-[#908fa0]"
                              }`}
                            >
                              SCORM {v}
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Metadata Inclusion */}
                <div>
                  <Label>Metadata Inclusion</Label>
                  <div className="flex flex-col gap-3">
                    {METADATA.map(({ label, value, set }) => (
                      <label
                        key={label}
                        className="flex items-center gap-3 cursor-pointer group"
                        onClick={() => set((v) => !v)}
                      >
                        <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-all ${
                          value ? "bg-[#c0c1ff] border-[#c0c1ff]" : "border-[#2e2e2e] group-hover:border-[#444444]"
                        }`}>
                          {value && (
                            <svg viewBox="0 0 10 10" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
                              <path d="M1.5 5L4 7.5 8.5 2.5" />
                            </svg>
                          )}
                        </div>
                        <span className={`text-[12px] transition-colors ${
                          value ? "text-[#dae2fd]" : "text-[#908fa0] group-hover:text-[#dae2fd]"
                        }`}>
                          {label}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* ── Progress / Log ── */}
            <AnimatePresence>
              {(exporting || exportError) && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden border-t border-[#2e2e2e]"
                >
                  <div className="px-7 py-4 flex flex-col gap-3">
                    {exporting && (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#c0c1ff] font-mono">
                            Processing Video Stream...
                          </span>
                          <span className="text-[10px] font-mono text-[#444444]">
                            ETA: {etaStr} • {Math.round(progress)}%
                          </span>
                        </div>
                        <div className="h-[3px] bg-[#252525] rounded-full overflow-hidden">
                          <motion.div
                            className="h-full bg-[#c0c1ff] rounded-full"
                            animate={{ width: `${progress}%` }}
                            transition={{ ease: "linear" }}
                          />
                        </div>
                        <div
                          ref={logRef}
                          className="bg-[#0d0d0d] border border-[#2e2e2e] rounded-lg p-3 h-[84px] overflow-y-auto font-mono text-[10px] leading-[18px]"
                        >
                          {logLines.map((line, i) => (
                            <div key={i} className="text-[#908fa0]">{line}</div>
                          ))}
                        </div>
                      </>
                    )}
                    {exportError && (
                      <p className="text-[12px] text-[#ff516a] bg-[#ff516a]/10 border border-[#ff516a]/20 rounded-lg px-3 py-2 font-mono">
                        {exportError}
                      </p>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ── Footer ── */}
            <div className="flex gap-3 px-7 py-4 border-t border-[#2e2e2e]">
              <button
                onClick={onClose}
                className="flex-1 py-2.5 rounded-xl border border-[#2e2e2e] text-[11px] font-mono font-bold uppercase tracking-widest text-[#908fa0] hover:text-[#dae2fd] hover:border-[#444444] transition-colors"
              >
                Cancel Export
              </button>
              <button
                onClick={handleSave}
                disabled={exporting}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#c0c1ff]/12 border border-[#c0c1ff]/35 text-[11px] font-mono font-bold uppercase tracking-widest text-[#c0c1ff] hover:bg-[#c0c1ff]/22 hover:border-[#c0c1ff]/55 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                  <rect x="2" y="2" width="12" height="12" rx="2"/>
                  <path d="M5 2v5h6V2"/>
                  <path d="M4 10h8"/>
                  <path d="M4 13h8"/>
                </svg>
                {exporting ? "Saving..." : "Save Lecture"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
