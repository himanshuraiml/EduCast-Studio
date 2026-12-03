import { useState, useEffect, useRef } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useShallow } from "zustand/react/shallow";
import { motion, AnimatePresence } from "framer-motion";
import { ipcListen } from "../../services/ipc";
import { useRecording } from "../../store/useRecording";
import { useSlidesStore } from "../../store/useSlidesStore";
import { useCaptions } from "../../store/useCaptions";
import {
  toYouTubeChapters,
  toWebVTT,
  toCourseraJSON,
  downloadText,
} from "../../export/chaptersExport";
import { downloadSCORMPackage } from "../../export/scorm";
import { downloadInteractiveWebPackage } from "../../export/interactiveWeb";
import { useBranding } from "../../store/useBranding";
import { willStreamCopy } from "../../utils/exportEligibility";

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
  exportMode?: "quick" | "refine";
}

type EncodingProfile = "lms" | "youtube" | "web";
type ScormVersion = "1.2" | "2004";
type WatermarkAnchor = "top-left" | "top-right" | "center" | "bottom-left" | "bottom-right";

const ENCODING_PROFILES: Array<{ id: EncodingProfile; label: string; detail: string }> = [
  { id: "lms",     label: "Crisp Master (1080p Full HD)",       detail: "H.264 • High-Fidelity • Razor Sharp Text (Recommended)" },
  { id: "youtube", label: "Ultra High-Res (4K Upscale)",        detail: "HEVC • 2160p • Maximum Definition" },
  { id: "web",     label: "Compact Web (720p Compressed)",      detail: "H.264 • Fast Start • Downscaled for Smaller Files" },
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
    <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--t2)] mb-3">
      {children}
    </p>
  );
}

function fmt(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "00:00:00";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return `${String(h).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function ExportModal({ open, onClose, exportMode = "quick" }: Props) {
  const { chapters, activeSegments, recordingBlob, programPath, quizCheckpoints } = useRecording(
    useShallow((s) => ({
      chapters: s.chapters,
      activeSegments: s.activeSegments,
      recordingBlob: s.recordingBlob,
      programPath: s.programPath,
      quizCheckpoints: s.quizCheckpoints,
    }))
  );
  const slideMarkers = useSlidesStore((s) => s.slideMarkers);
  const lines = useCaptions((s) => s.lines);
  const branding = useBranding((s) => s.branding);

  // If no manual chapters are set, automatically derive chapters from slide markers
  const effectiveChapters = chapters.length > 0
    ? chapters
    : slideMarkers.map((sm) => ({
        id: sm.id,
        timestamp: sm.timestamp,
        label: sm.title || `Slide ${sm.slideIndex}`,
      }));

  const [encodingProfile, setEncodingProfile] = useState<EncodingProfile>("lms");
  const [scormEnabled, setScormEnabled]         = useState(true);
  const [scormVersion, setScormVersion]         = useState<ScormVersion>("1.2");
  const [exportInteractiveWeb, setExportInteractiveWeb] = useState(true);
  const [generateCaptions, setGenerateCaptions] = useState(true);
  const [embedChapters, setEmbedChapters]       = useState(true);
  const [exportJSON, setExportJSON]             = useState(false);
  const [normalizeAudio, setNormalizeAudio]     = useState(exportMode === "refine");
  const [watermarkAnchor, setWatermarkAnchor]   = useState<WatermarkAnchor>("bottom-right");
  const [watermarkFile, setWatermarkFile]       = useState<File | null>(null);
  const [instructorName, setInstructorName]     = useState("");
  const [department, setDepartment]             = useState("");
  const [exporting, setExporting]               = useState(false);
  const [progress, setProgress]                 = useState(0);
  const [exportError, setExportError]           = useState<string | null>(null);
  const [logLines, setLogLines]                 = useState<string[]>([]);

  const logRef = useRef<HTMLDivElement>(null);
  // Temp input written only on the blob fallback path; deleted once the export finishes.
  const tempInputRef = useRef<string | null>(null);

  async function removeTempInput() {
    const path = tempInputRef.current;
    if (!path) return;
    tempInputRef.current = null;
    try {
      const { remove } = await import("@tauri-apps/plugin-fs");
      await remove(path);
    } catch (err) {
      console.warn("[ExportModal] failed to remove temp export input", err);
    }
  }

  useEffect(() => {
    if (open) setNormalizeAudio(exportMode === "refine");
  }, [open, exportMode]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const cleanups: Array<() => void> = [];
    const track = (p: Promise<() => void>) =>
      p.then((fn) => {
        if (cancelled) fn();
        else cleanups.push(fn);
      });
    track(
      ipcListen<number>("export://error", (code) => {
        setExporting(false);
        setExportError(`Export failed (code ${code})`);
        void removeTempInput();
      })
    );
    track(
      ipcListen<{ percentage: number }>("export://progress", (p) => {
        setProgress(30 + Math.round(p.percentage * 0.65));
      })
    );
    track(
      ipcListen("export://complete", () => {
        setProgress(100);
        setExporting(false);
        void removeTempInput();
      })
    );
    return () => {
      cancelled = true;
      cleanups.forEach((fn) => fn());
    };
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

  const PROFILE_SETTINGS: Record<EncodingProfile, { resolution: string; preset: string; format: string }> = {
    lms:     { resolution: "1080p", preset: "medium", format: "h264" },
    youtube: { resolution: "2160p", preset: "medium", format: "hevc" },
    web:     { resolution: "720p",  preset: "fast",   format: "h264" },
  };

  async function handleSave() {
    // Tauri: the finished program MP4 is exported straight from its path; the
    // Blob is only a browser-preview fallback and is loaded lazily when needed.
    const usePath = isTauri() && !!programPath;
    const blob: Blob | null = usePath ? null : recordingBlob;
    if (!usePath && (!blob || blob.size === 0)) {
      setExportError("No recording found. Record something before exporting.");
      return;
    }
    let packageBlobPromise: Promise<Blob> | null = null;
    const getPackageBlob = (): Promise<Blob> => {
      if (blob) return Promise.resolve(blob);
      packageBlobPromise ??= fetch(convertFileSrc(programPath!)).then((r) => r.blob());
      return packageBlobPromise;
    };
    setExportError(null);
    setExporting(true);
    setProgress(0);
    setLogLines([]);

    try {
      const ts = Date.now();
      const { resolution, preset, format } = PROFILE_SETTINGS[encodingProfile];

      if (isTauri()) {
        // ── Tauri path: transcode via FFmpeg sidecar ──
        const [{ save }, { writeFile }] = await Promise.all([
          import("@tauri-apps/plugin-dialog"),
          import("@tauri-apps/plugin-fs"),
        ]);
        const { getOrCreateCacheDir } = await import("../../utils/cacheDir");
        const { invoke } = await import("@tauri-apps/api/core");

        // 1. Input: the recorded file itself, or (fallback) a temp copy of the blob
        setProgress(5);
        let inputPath: string;
        if (usePath) {
          inputPath = programPath!;
        } else {
          const cacheDir = await getOrCreateCacheDir();
          const ext = blob!.type.includes("mp4") ? "mp4" : "webm";
          inputPath = `${cacheDir}/educast_input_${ts}.${ext}`;
          const bytes = new Uint8Array(await blob!.arrayBuffer());
          await writeFile(inputPath, bytes);
          tempInputRef.current = inputPath;
        }
        setProgress(15);

        // 2. Ask user where to save the output MP4
        const outputPath = await save({
          defaultPath: `EduCast_${ts}.mp4`,
          filters: [{ name: "Video", extensions: ["mp4"] }],
        });
        if (!outputPath) { setExporting(false); void removeTempInput(); return; }
        setProgress(30);

        // 3. Transcode via Tauri (progress comes from export://progress IPC events)
        const activeRanges = activeSegments
          .filter((s) => !s.deleted)
          .map((s) => ({
            start_ms: Math.round(s.startMs),
            end_ms: Math.round(s.endMs),
          }));

        await invoke("start_export", {
          request: {
            input_path: inputPath,
            output_path: outputPath,
            resolution,
            fps: 30,
            format,
            preset,
            watermark_path: branding.watermarkPath ?? null,
            captions_path: null,
            active_segments: activeRanges.length > 0 ? activeRanges : null,
            normalize_audio: normalizeAudio,
            export_mode: exportMode,
          },
        });
        // Completion handled by export://complete IPC event in useEffect above
      } else {
        // ── Browser fallback: save raw webm (no FFmpeg available) ──
        const saved = await saveBlobToDisk(blob!, `EduCast_${ts}.webm`);
        if (!saved) { setExporting(false); return; }
        setProgress(70);
      }

      // ── Sidecar metadata exports (both paths) ──
      const videoFilename = `EduCast_${ts}.mp4`;
      const captionVTT = generateCaptions && lines.length > 0 ? toWebVTT(lines) : null;
      if (captionVTT) downloadText("captions.vtt", captionVTT, "text/vtt");
      if (embedChapters && effectiveChapters.length > 0)
        downloadText("chapters.txt", toYouTubeChapters(effectiveChapters));
      if (exportJSON)
        downloadText("session-meta.json", toCourseraJSON(effectiveChapters, lines), "application/json");

      if (scormEnabled) {
        await downloadSCORMPackage(
          {
            title: instructorName ? `${instructorName} — EduCast Lecture` : "EduCast Lecture",
            version: scormVersion,
            videoFilename,
            chapters: effectiveChapters,
            captions: lines,
            quizCheckpoints,
          },
          await getPackageBlob()
        );
      }

      if (exportInteractiveWeb) {
        await downloadInteractiveWebPackage(
          {
            title: instructorName ? `${instructorName} — EduCast Lecture` : "EduCast Lecture",
            videoFilename,
            chapters: effectiveChapters,
            captions: lines,
            quizCheckpoints,
          },
          await getPackageBlob()
        );
      }

      // Browser path finishes here; Tauri path finishes via IPC event
      if (!isTauri()) {
        setProgress(100);
        setExporting(false);
      }
    } catch (e: unknown) {
      console.error("Export failed:", e);
      const errMsg = e instanceof Error 
        ? e.message 
        : typeof e === "string" 
        ? e 
        : JSON.stringify(e);
      setExportError(`Export failed: ${errMsg}`);
      setExporting(false);
      void removeTempInput();
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file?.type === "image/png") setWatermarkFile(file);
  }

  const remaining = Math.max(0, Math.round(((100 - progress) / 100) * 165));
  const etaStr = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;

  const streamCopyEligible = willStreamCopy({
    exportMode,
    normalizeAudio,
    watermarkPath: branding.watermarkPath ?? null,
  });

  const METADATA = [
    { label: "Normalise Audio to −16 LUFS (Broadcast Standard)", value: normalizeAudio, set: setNormalizeAudio },
    { label: "Generate .vtt Captions",  value: generateCaptions, set: setGenerateCaptions },
    {
      label: effectiveChapters.length > 0
        ? `Embed Chapter Markers (${effectiveChapters.length} slide chapter${effectiveChapters.length !== 1 ? "s" : ""})`
        : "Embed Chapter Markers",
      value: embedChapters,
      set: setEmbedChapters,
    },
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md"
          onClick={(e) => { if (e.target === e.currentTarget && !exporting) onClose(); }}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 10 }}
            transition={{ type: "spring", stiffness: 400, damping: 36 }}
            className="bg-[var(--g1)] border border-[var(--ln)] rounded-2xl w-[1080px] max-w-[95vw] flex flex-col shadow-2xl overflow-hidden"
          >
            {/* ── Header ── */}
            <div className="flex items-center justify-between px-7 py-5 border-b border-[var(--ln)]">
              <div className="flex items-center gap-3">
                <h2 className="text-[12px] font-bold uppercase tracking-[0.22em] text-[var(--t0)]">
                  Export Lecture
                </h2>
                {streamCopyEligible ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--good-wash)] border border-[var(--good)] text-[var(--good)]">
                    Stream copy ≈ 8 s
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--armed)]/15 border border-[var(--armed)] text-[var(--armed)]">
                    Re-composite ≈ 4 min
                  </span>
                )}
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--t2)] hover:text-[var(--t0)] hover:bg-[var(--g2)] transition-colors"
              >
                <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="w-3 h-3">
                  <path d="M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5" />
                </svg>
              </button>
            </div>

            {/* ── Two-column body ── */}
            <div className="flex">

              {/* ── LEFT: Brand + Lower-thirds ── */}
              <div className="w-[400px] shrink-0 px-7 py-6 border-r border-[var(--ln)] flex flex-col gap-6">

                {/* Brand Assets */}
                <div>
                  <Label>Brand Assets</Label>
                  <div
                    onDrop={handleDrop}
                    onDragOver={(e) => e.preventDefault()}
                    className="border-2 border-dashed border-[var(--ln)] rounded-xl h-[128px] flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-[var(--sel)] hover:bg-[var(--sel-w)] transition-all group"
                  >
                    {watermarkFile ? (
                      <>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6 text-[var(--sel)]">
                          <path d="M9 12l2 2 4-4"/><rect x="3" y="3" width="18" height="18" rx="3"/>
                        </svg>
                        <span className="text-[11px] text-[var(--sel)] font-mono">{watermarkFile.name}</span>
                        <button
                          onClick={() => setWatermarkFile(null)}
                          className="text-[10px] text-[var(--t3)] hover:text-[var(--tally)] transition-colors font-mono"
                        >
                          Remove
                        </button>
                      </>
                    ) : (
                      <>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" className="w-9 h-9 text-[var(--ln)] group-hover:text-[var(--t2)] transition-colors">
                          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                          <polyline points="14,2 14,8 20,8"/>
                          <line x1="12" y1="18" x2="12" y2="12"/>
                          <line x1="9" y1="15" x2="15" y2="15"/>
                        </svg>
                        <span className="text-[11px] text-[var(--t3)] group-hover:text-[var(--t2)] transition-colors font-mono">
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
                              ? "border-[var(--sel)] bg-[var(--sel-w)]"
                              : "border-[var(--ln)] bg-[var(--g2)] hover:border-[var(--ln2)]"
                          }`}
                        >
                          {watermarkAnchor === pos && (
                            <div className="w-2 h-2 rounded-full bg-[var(--sel)]" />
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
                      className="w-full bg-[var(--g2)] border border-[var(--ln)] rounded-lg px-4 py-2.5 text-[12px] text-[var(--t0)] placeholder-[var(--t3)] focus:outline-none focus:border-[var(--sel)] transition-colors font-mono"
                    />
                    <input
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="Dept. of Advanced Computing"
                      className="w-full bg-[var(--g2)] border border-[var(--ln)] rounded-lg px-4 py-2.5 text-[12px] text-[var(--t0)] placeholder-[var(--t3)] focus:outline-none focus:border-[var(--sel)] transition-colors font-mono"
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
                            ? "bg-[var(--g2)] border-[var(--sel)]"
                            : "border-[var(--ln)] hover:border-[var(--ln2)] hover:bg-[var(--g2)]"
                        }`}
                      >
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                          encodingProfile === p.id ? "border-[var(--sel)]" : "border-[var(--ln)]"
                        }`}>
                          {encodingProfile === p.id && (
                            <div className="w-2 h-2 rounded-full bg-[var(--sel)]" />
                          )}
                        </div>
                        <div>
                          <div className={`text-[12px] font-semibold transition-colors ${
                            encodingProfile === p.id ? "text-[var(--t0)]" : "text-[var(--t2)]"
                          }`}>
                            {p.label}
                          </div>
                          <div className="text-[10px] text-[var(--t3)] mt-0.5 font-mono">{p.detail}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* SCORM Package */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--t3)]">
                      SCORM Package
                    </span>
                    <button
                      onClick={() => setScormEnabled((v) => !v)}
                      className={`w-10 h-5 rounded-full relative transition-colors ${
                        scormEnabled ? "bg-[var(--sel)]" : "bg-[var(--g2)]"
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
                        <div className="flex rounded-lg overflow-hidden border border-[var(--ln)]">
                          {(["1.2", "2004"] as ScormVersion[]).map((v) => (
                            <button
                              key={v}
                              onClick={() => setScormVersion(v)}
                              className={`flex-1 py-2 text-[11px] font-bold font-mono uppercase tracking-widest transition-all ${
                                scormVersion === v
                                  ? "bg-[var(--g2)] text-[var(--t0)]"
                                  : "text-[var(--t3)] hover:text-[var(--t2)]"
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

                {/* Standalone Interactive Web Package */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--t3)] block">
                        Interactive Web Package (.zip)
                      </span>
                      <span className="text-[10px] text-[var(--t2)]">Self-hosted player with quiz overlays</span>
                    </div>
                    <button
                      onClick={() => setExportInteractiveWeb((v) => !v)}
                      className={`w-10 h-5 rounded-full relative transition-colors ${
                        exportInteractiveWeb ? "bg-[var(--sel)]" : "bg-[var(--g2)]"
                      }`}
                    >
                      <motion.div
                        animate={{ left: exportInteractiveWeb ? "22px" : "2px" }}
                        transition={{ type: "spring", stiffness: 500, damping: 40 }}
                        className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow"
                      />
                    </button>
                  </div>
                </div>

                {/* Quiz Checkpoint Info Badge */}
                {quizCheckpoints.length > 0 && (
                  <div className="p-3 bg-[var(--sel-w)] border border-[var(--sel-l)] rounded-xl flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-[var(--sel)] animate-pulse" />
                      <span className="text-xs text-[var(--t0)] font-medium">
                        {quizCheckpoints.length} Interactive Quiz Checkpoint{quizCheckpoints.length > 1 ? "s" : ""}
                      </span>
                    </div>
                    <span className="text-[10px] text-[var(--sel)] font-mono">SCORM & Web Ready</span>
                  </div>
                )}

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
                          value ? "bg-[var(--sel)] border-[var(--sel)]" : "border-[var(--ln)] group-hover:border-[var(--ln2)]"
                        }`}>
                          {value && (
                            <svg viewBox="0 0 10 10" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
                              <path d="M1.5 5L4 7.5 8.5 2.5" />
                            </svg>
                          )}
                        </div>
                        <span className={`text-[12px] transition-colors ${
                          value ? "text-[var(--t0)]" : "text-[var(--t2)] group-hover:text-[var(--t0)]"
                        }`}>
                          {label}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* ── Cuts / Trim Summary ── */}
                {activeSegments.length > 0 && (
                  <div>
                    <Label>Applied Cuts</Label>
                    <div className="flex flex-col gap-1.5 p-3 rounded-xl border border-[var(--ln)] bg-[var(--g2)]">
                      {activeSegments.filter((s) => !s.deleted).length > 0 ? (
                        <span className="text-[11px] font-mono text-[var(--t0)]">
                          {activeSegments.filter((s) => !s.deleted).length} segment{activeSegments.filter((s) => !s.deleted).length !== 1 ? "s" : ""} · {fmt(
                            activeSegments
                              .filter((s) => !s.deleted)
                              .reduce((acc, s) => acc + (s.endMs - s.startMs), 0)
                          )} final
                        </span>
                      ) : null}
                      {activeSegments.filter((s) => s.deleted).length > 0 && (
                        <span className="text-[10px] font-mono text-[var(--tally)]">
                          {activeSegments.filter((s) => s.deleted).length} segment{activeSegments.filter((s) => s.deleted).length !== 1 ? "s" : ""} excluded
                        </span>
                      )}
                      {!isTauri() && activeSegments.some((s) => s.deleted) && (
                        <span className="text-[10px] font-mono text-[var(--armed)] mt-1">
                          Cuts applied during Tauri export. Browser download includes full recording.
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ── Progress / Log ── */}
            <AnimatePresence>
              {(exporting || exportError) && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden border-t border-[var(--ln)]"
                >
                  <div className="px-7 py-4 flex flex-col gap-3">
                    {exporting && (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--sel)] font-mono">
                            Processing Video Stream...
                          </span>
                          <span className="text-[10px] font-mono text-[var(--t3)]">
                            ETA: {etaStr} • {Math.round(progress)}%
                          </span>
                        </div>
                        <div className="h-[3px] bg-[var(--g2)] rounded-full overflow-hidden">
                          <motion.div
                            className="h-full bg-[var(--sel)] rounded-full"
                            animate={{ width: `${progress}%` }}
                            transition={{ ease: "linear" }}
                          />
                        </div>
                        <div
                          ref={logRef}
                          className="bg-[var(--g0)] border border-[var(--ln)] rounded-lg p-3 h-[84px] overflow-y-auto font-mono text-[10px] leading-[18px]"
                        >
                          {logLines.map((line, i) => (
                            <div key={i} className="text-[var(--t2)]">{line}</div>
                          ))}
                        </div>
                      </>
                    )}
                    {exportError && (
                      <p className="text-[12px] text-[var(--tally)] bg-[var(--tally-wash)] border border-[var(--tally)] rounded-lg px-3 py-2 font-mono">
                        {exportError}
                      </p>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ── Footer ── */}
            <div className="flex gap-3 px-7 py-4 border-t border-[var(--ln)]">
              <button
                onClick={onClose}
                className="flex-1 py-2.5 rounded-xl border border-[var(--ln)] text-[11px] font-mono font-bold uppercase tracking-widest text-[var(--t2)] hover:text-[var(--t0)] hover:border-[var(--ln2)] transition-colors"
              >
                Cancel Export
              </button>
              <button
                onClick={handleSave}
                disabled={exporting}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[var(--sel-w)] border border-[var(--sel-l)] text-[11px] font-mono font-bold uppercase tracking-widest text-[var(--sel)] hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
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
