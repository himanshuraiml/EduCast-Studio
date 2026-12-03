import { memo, useState, useCallback, useRef, useEffect, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { usePrompterWindow } from "../../store/usePrompterWindow";
import { useCaptions, parseScriptSlideSections } from "../../store/useCaptions";
import { useSlidesStore } from "../../store/useSlidesStore";
import { useDrawing } from "../../store/useDrawing";
import { useRecording } from "../../store/useRecording";
import { renderLowerThirdBanner, renderFormulaBanner } from "../../utils/bannerRenderer";
import "./studio-stage.css";
import { setBannerOverlay } from "../../services/nativeDevices";

interface StagedMediaItem {
  id: string;
  name: string;
  url: string;
  path?: string;
  size: string;
}

interface StudioAssetBinProps {
  onNotify: (message: string) => void;
  activeLowerThird?: { visible: boolean; tag: string; title: string; sub: string };
  onSetLowerThird: (banner: { visible: boolean; tag: string; title: string; sub: string }) => void;
  activeFormulaBanner?: { visible: boolean; formula: string; desc: string };
  onSetFormulaBanner: (formula: { visible: boolean; formula: string; desc: string }) => void;
  activeMediaOverlay: { visible: boolean; url: string; path?: string; name: string } | null;
  onSetMediaOverlay: (media: { visible: boolean; url: string; path?: string; name: string } | null) => void;
  /** Bumped (any change) to switch to the Script tab — see Eye Prompter in StageCompositor. */
  focusScriptSignal?: number;
}

function StudioAssetBin({
  onNotify,
  activeLowerThird,
  onSetLowerThird,
  activeFormulaBanner,
  onSetFormulaBanner,
  activeMediaOverlay,
  onSetMediaOverlay,
  focusScriptSignal,
}: StudioAssetBinProps) {
  type AssetBinTab = "script" | "chapters" | "overlays" | "inking";
  const [activeTab, setActiveTab] = useState<AssetBinTab>("script");

  // Switch to Script tab when focusScriptSignal triggers
  useEffect(() => {
    if (focusScriptSignal != null && focusScriptSignal > 0) {
      setActiveTab("script");
    }
  }, [focusScriptSignal]);

  // Staged Media state
  const [mediaAssets, setMediaAssets] = useState<StagedMediaItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFilesAdded = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const newItems: StagedMediaItem[] = [];

      for (const f of Array.from(files)) {
        const id = crypto.randomUUID();
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => resolve(URL.createObjectURL(f));
          reader.readAsDataURL(f);
        });
        let diskPath: string | undefined = undefined;

        if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
          try {
            const [{ writeFile }] = await Promise.all([
              import("@tauri-apps/plugin-fs"),
            ]);
            const { getOrCreateCacheDir } = await import("../../utils/cacheDir");
            const dir = await getOrCreateCacheDir();
            const ext = f.name.split(".").pop()?.toLowerCase() || "png";
            const path = `${dir}/educast_media_${id}.${ext}`;
            const bytes = new Uint8Array(await f.arrayBuffer());
            await writeFile(path, bytes);
            diskPath = path;
          } catch (e) {
            console.warn("[StudioAssetBin] Failed to persist media file to disk cache:", e);
          }
        }

        newItems.push({
          id,
          name: f.name,
          url: dataUrl,
          path: diskPath || dataUrl,
          size: `${(f.size / 1024).toFixed(0)} KB`,
        });
      }

      setMediaAssets((prev) => [...prev, ...newItems]);
      onNotify(`Added ${newItems.length} media asset${newItems.length > 1 ? "s" : ""}`);
    },
    [onNotify]
  );

  // Teleprompter state
  const { scriptText, setScriptText, teleprompter, setTeleprompter, jumpToSlide } = useCaptions(
    useShallow((s) => ({
      scriptText: s.scriptText,
      setScriptText: s.setScriptText,
      teleprompter: s.teleprompter,
      setTeleprompter: s.setTeleprompter,
      jumpToSlide: s.jumpToSlide,
    }))
  );
  const prompterOpen = usePrompterWindow((s) => s.open);
  const { activeSlideIndex, setActiveSlideIndex } = useSlidesStore();
  const [editScriptOpen, setEditScriptOpen] = useState(false);
  const scriptTextareaRef = useRef<HTMLTextAreaElement>(null);

  const scriptSections = useMemo(() => {
    return parseScriptSlideSections(scriptText);
  }, [scriptText]);

  const hasSlideTags = useMemo(() => {
    return /\[Slide\s*\d+/i.test(scriptText);
  }, [scriptText]);

  const handleInsertSlideTag = () => {
    const existing = hasSlideTags ? scriptSections : [];
    const nextIdx = existing.length > 0 ? Math.max(...existing.map((sec) => sec.slideIndex)) + 1 : 1;
    const tag = scriptText ? `\n\n[Slide ${nextIdx}]\n` : `[Slide ${nextIdx}]\n`;
    const textarea = scriptTextareaRef.current;
    if (textarea) {
      const start = textarea.selectionStart ?? scriptText.length;
      const end = textarea.selectionEnd ?? scriptText.length;
      const updated = scriptText.slice(0, start) + tag + scriptText.slice(end);
      setScriptText(updated);
      setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(start + tag.length, start + tag.length);
      }, 10);
    } else {
      setScriptText(scriptText ? `${scriptText}${tag}` : tag);
    }
    onNotify(`Inserted [Slide ${nextIdx}] Tag`);
  };

  // Custom Banner Creator state
  const [bannerTag, setBannerTag] = useState("Topic 1");
  const [bannerTitle, setBannerTitle] = useState("Introduction to Today's Lecture");
  const [bannerSub, setBannerSub] = useState("Key Principles & Core Takeaways");

  // Custom Formula / Callout state
  const [formulaDesc, setFormulaDesc] = useState("Key Formula");
  const [formulaText, setFormulaText] = useState("f(x) = ax + b");

  // Drawing state
  const {
    color: drawingColor,
    strokeWidth: drawingStrokeWidth,
    setColor: setDrawingColor,
    setStrokeWidth: setDrawingStrokeWidth,
    setTool: setDrawingTool,
    setPendingStamp,
    setEnabled: setDrawingEnabled,
    clearStrokes,
  } = useDrawing();

  // Recording bookmarks
  const { elapsedMs, chapters, addChapter } = useRecording();

  // Arms a stamp: the next click on the stage places this glyph there
  // (StageCompositor's canvas checks tool === "stamp" + pendingStamp).
  const handleAddStamp = useCallback(
    (stamp: string) => {
      const stampColors: Record<string, string> = {
        "➔": "#38bdf8",
        "✓": "#10b981",
        "★": "#f59e0b",
        "⚠": "#ef4444",
        "?": "#8b5cf6",
      };
      const col = stampColors[stamp] || "#38bdf8";
      setDrawingColor(col);
      setDrawingTool("stamp");
      setPendingStamp(stamp);
      setDrawingEnabled(true);
      onNotify(`Stamp [${stamp}] armed — click the stage to place it`);
    },
    [setDrawingColor, setDrawingTool, setPendingStamp, setDrawingEnabled, onNotify]
  );

  // Handle drop chapter
  const handleDropChapter = useCallback(() => {
    const nextIdx = chapters.length + 1;
    const label = `Chapter ${nextIdx}: Checkpoint`;
    addChapter({
      id: crypto.randomUUID(),
      timestamp: elapsedMs,
      label,
    });
    onNotify(`Dropped Chapter Marker at ${formatTime(elapsedMs)}`);
  }, [chapters.length, elapsedMs, addChapter, onNotify]);

  function formatTime(ms: number): string {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const h = Math.floor(m / 60);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(h)}:${pad(m % 60)}:${pad(s % 60)}`;
  }


  const lastChapter = chapters.length > 0 ? chapters[chapters.length - 1] : null;
  const sectionsToShow = hasSlideTags ? scriptSections : [];
  const tabs: { id: AssetBinTab; label: string; badge?: number }[] = [
    { id: "script", label: "Script" },
    { id: "chapters", label: "Chapters", badge: chapters.length },
    { id: "overlays", label: "Overlays" },
    { id: "inking", label: "Ink" },
  ];

  return (
    <aside className="panel-right">
      <div className="rp-tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={`rp-tab ${activeTab === t.id ? "active" : ""}`}
            onClick={() => setActiveTab(t.id)}
          >
            <span>{t.label}</span>
            {t.badge ? <span className="rp-badge">{t.badge}</span> : null}
          </button>
        ))}
      </div>

      {/* SCRIPT */}
      {activeTab === "script" && (
        <div className="rp-body">
          <div className={`rp-status ${prompterOpen ? "on" : ""}`}>
            <span>
              <span className="dot" />
              {prompterOpen ? "Prompter on · following slide" : "Prompter off"}
            </span>
            <span style={{ display: "flex", gap: 10 }}>
              <button
                type="button"
                className="rp-link"
                onClick={() => {
                  void usePrompterWindow.getState().toggle();
                }}
                title="Open or close the always-on-top prompter window (P)"
              >
                {prompterOpen ? "Close [P]" : "Open [P]"}
              </button>
              <button type="button" className="rp-link" onClick={() => setEditScriptOpen(!editScriptOpen)}>
                {editScriptOpen ? "Done Editing" : "Edit Script"}
              </button>
            </span>
          </div>

          {editScriptOpen ? (
            <div className="flex flex-col gap-2">
              <div className="rp-row">
                <span className="text-[11px] text-[var(--muted)] rp-mono">
                  {hasSlideTags ? `${scriptSections.length} Slide Sections` : "Continuous Document"}
                </span>
                <button type="button" onClick={handleInsertSlideTag} className="rp-btn accent" title="Insert [Slide N] tag at cursor">
                  + Slide Tag
                </button>
              </div>
              <textarea
                ref={scriptTextareaRef}
                className="rp-input"
                style={{ height: 260, resize: "none", lineHeight: 1.5 }}
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                placeholder="Paste or type your lecture script. Use [Slide 1], [Slide 2] to sync with slides…"
                autoFocus
              />
            </div>
          ) : scriptText ? (
            hasSlideTags ? (
              <div className="flex flex-col gap-4">
                {sectionsToShow.map((sec) => {
                  const isCurrent = activeSlideIndex === sec.slideIndex;
                  return (
                    <div
                      key={`sec-${sec.slideIndex}`}
                      className={`script-sec ${isCurrent ? "current" : ""}`}
                      onClick={() => {
                        setActiveSlideIndex(sec.slideIndex);
                        jumpToSlide(sec.slideIndex);
                        onNotify(`Switched to Slide ${sec.slideIndex}`);
                      }}
                    >
                      <span className="script-tag">Slide {sec.slideIndex}{sec.title ? ` · ${sec.title}` : ""}</span>
                      <div className="script-text">
                        {sec.content || <em>No notes for Slide {sec.slideIndex}</em>}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="script-text" style={{ color: "var(--muted)" }}>{scriptText}</div>
                <div className="rp-card">
                  <span className="text-[12px] text-[var(--muted)]">Tip: Add [Slide 1], [Slide 2] to sync with slides</span>
                  <button type="button" onClick={() => setEditScriptOpen(true)} className="rp-btn accent" style={{ alignSelf: "flex-start" }}>
                    Add Tags
                  </button>
                </div>
              </div>
            )
          ) : (
            <div className="text-center py-8 text-[var(--faint)] text-xs flex flex-col items-center gap-2">
              <span>No lecture script entered yet.</span>
              <button onClick={() => setEditScriptOpen(true)} className="rp-btn accent">
                + Add Talking Points
              </button>
            </div>
          )}

          <div className="rp-card" style={{ marginTop: "auto" }}>
            <span className="rp-h">Auto-scroll</span>
            <div className="rp-row">
              <div className="flex gap-1">
                {[1, 2, 3, 5].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    className={`rp-btn rp-mono ${teleprompter.speed === spd ? "accent" : ""}`}
                    onClick={() => setTeleprompter({ speed: spd })}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={`rp-btn ${teleprompter.scrollPlaying ? "accent" : ""}`}
                onClick={() => setTeleprompter({ scrollPlaying: !teleprompter.scrollPlaying })}
              >
                {teleprompter.scrollPlaying ? "Pause Scroll" : "Start Scroll"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CHAPTERS */}
      {activeTab === "chapters" && (
        <div className="rp-body">
          <div className="rp-row">
            <span className="rp-h">Session Chapters</span>
            <button type="button" className="rp-btn accent" onClick={handleDropChapter}>
              + Drop <span className="kbd">M</span>
            </button>
          </div>
          <div className="flex flex-col gap-1.5">
            {chapters.length === 0 ? (
              <div className="text-center py-8 text-xs text-[var(--faint)] flex flex-col items-center gap-1">
                <span>No chapter markers dropped yet.</span>
                <span>
                  Press <span className="kbd">M</span> during recording to drop bookmarks.
                </span>
              </div>
            ) : (
              chapters.map((ch) => (
                <div key={ch.id} className="rp-ch">
                  <span className="rp-mono text-[var(--accent)]">{formatTime(ch.timestamp)}</span>
                  <span className="truncate">{ch.label}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* OVERLAYS: banners first, then media */}
      {activeTab === "overlays" && (
        <div className="rp-body">
          <span className="rp-h">Broadcast Lower Thirds</span>
          {/* Topic Card Customizer */}
          <div className="rp-card">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-cyan-400 uppercase">Topic Banner</span>
              <button
                className={`px-2.5 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                  activeLowerThird?.visible
                    ? "bg-red-500/20 text-red-400 hover:bg-red-500/30"
                    : "bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30"
                }`}
                onClick={async () => {
                  if (activeLowerThird?.visible) {
                    try {
                      await setBannerOverlay(null);
                    } catch (_) {}
                    onSetLowerThird({ visible: false, tag: "", title: "", sub: "" });
                    onNotify("Removed topic banner from stage");
                  } else {
                    try {
                      const bannerPath = await renderLowerThirdBanner(bannerTag, bannerTitle, bannerSub);
                      await setBannerOverlay(bannerPath, "bottom-left");
                      onSetLowerThird({
                        visible: true,
                        tag: bannerTag,
                        title: bannerTitle,
                        sub: bannerSub,
                      });
                      onSetFormulaBanner({ visible: false, formula: "", desc: "" });
                      onNotify("Pushed Topic Banner to Stage & Recording");
                    } catch (err) {
                      console.error("Failed to push banner:", err);
                      onNotify("Failed to push topic banner");
                    }
                  }
                }}
              >
                {activeLowerThird?.visible ? "HIDE" : "PUSH LIVE"}
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <input
                type="text"
                className="rp-input"
                placeholder="Tag (e.g. Chapter 1 / Section A)"
                value={bannerTag}
                onChange={(e) => setBannerTag(e.target.value)}
              />
              <input
                type="text"
                className="rp-input"
                placeholder="Main Title"
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
              />
              <input
                type="text"
                className="rp-input"
                placeholder="Subtitle / Key Takeaway"
                value={bannerSub}
                onChange={(e) => setBannerSub(e.target.value)}
              />
            </div>
          </div>

          {/* Formula / Callout Pill */}
          <div className="rp-card">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-amber-400 uppercase">Callout / Formula Pill</span>
              <button
                className={`px-2.5 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                  activeFormulaBanner?.visible
                    ? "bg-red-500/20 text-red-400 hover:bg-red-500/30"
                    : "bg-amber-500/20 text-amber-300 hover:bg-amber-500/30"
                }`}
                onClick={async () => {
                  if (activeFormulaBanner?.visible) {
                    try {
                      await setBannerOverlay(null);
                    } catch (_) {}
                    onSetFormulaBanner({ visible: false, formula: "", desc: "" });
                    onNotify("Removed formula callout from stage");
                  } else {
                    try {
                      const formulaPath = await renderFormulaBanner(formulaDesc, formulaText);
                      await setBannerOverlay(formulaPath, "top-left");
                      onSetFormulaBanner({
                        visible: true,
                        desc: formulaDesc,
                        formula: formulaText,
                      });
                      onSetLowerThird({ visible: false, tag: "", title: "", sub: "" });
                      onNotify("Pushed Formula Callout to Stage & Recording");
                    } catch (err) {
                      console.error("Failed to push formula callout:", err);
                      onNotify("Failed to push formula callout");
                    }
                  }
                }}
              >
                {activeFormulaBanner?.visible ? "HIDE" : "PUSH LIVE"}
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <input
                type="text"
                className="rp-input"
                placeholder="Callout label (e.g. Key Formula)"
                value={formulaDesc}
                onChange={(e) => setFormulaDesc(e.target.value)}
              />
              <input
                type="text"
                className="rp-input rp-mono"
                placeholder="Formula or Definition"
                value={formulaText}
                onChange={(e) => setFormulaText(e.target.value)}
              />
            </div>
          </div>

          {/* Clear Active Stage Overlays */}
          <button
            className="py-2 rounded-[var(--radius-md)] bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 transition-colors cursor-pointer"
            onClick={async () => {
              try {
                await setBannerOverlay(null);
              } catch (_) {}
              onSetLowerThird({ visible: false, tag: "", title: "", sub: "" });
              onSetFormulaBanner({ visible: false, formula: "", desc: "" });
              onNotify("Cleared Stage Overlays");
            }}
          >
            Clear Active Stage Overlays
          </button>
          <span className="rp-h" style={{ marginTop: 6 }}>Staged Media</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              handleFilesAdded(e.target.files);
              if (e.target) e.target.value = "";
            }}
          />

          <button
            className="w-full py-2.5 px-3 rounded-[var(--radius-md)] border border-dashed border-cyan-500/40 hover:border-cyan-400 bg-cyan-500/5 hover:bg-cyan-500/10 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
            onClick={() => fileInputRef.current?.click()}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <span>Upload Image / Diagram Asset</span>
          </button>

          {mediaAssets.length === 0 ? (
            <div className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-surface-raised)] border border-[var(--border-subtle)] text-center flex flex-col items-center gap-1.5">
              <svg className="w-8 h-8 text-slate-500 mb-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
              <div className="text-xs font-semibold text-slate-300">No media assets staged</div>
              <div className="text-[11px] text-slate-500 max-w-[200px]">
                Upload PNG, JPG, or SVG images to present formulas, charts, or visual aids over your stage.
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {mediaAssets.map((asset) => {
                const isLive = activeMediaOverlay?.url === asset.url && activeMediaOverlay?.visible;
                return (
                  <div
                    key={asset.id}
                    className={`p-2.5 rounded-[var(--radius-md)] bg-[var(--bg-surface-raised)] border transition-colors flex items-center gap-2.5 ${
                      isLive ? "border-cyan-500/50 bg-cyan-950/20" : "border-[var(--border-subtle)]"
                    }`}
                  >
                    <img
                      src={asset.url}
                      alt={asset.name}
                      className="w-10 h-10 object-cover rounded bg-black/50 border border-white/10 flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-white truncate" title={asset.name}>
                        {asset.name}
                      </div>
                      <div className="text-[10px] text-slate-400">{asset.size}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                          isLive
                            ? "bg-red-500/20 text-red-400 hover:bg-red-500/30"
                            : "bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30"
                        }`}
                        onClick={() => {
                          if (isLive) {
                            onSetMediaOverlay(null);
                            onNotify("Removed media overlay from stage");
                          } else {
                            onSetMediaOverlay({ visible: true, url: asset.url, path: asset.path, name: asset.name });
                            onNotify(`Displaying ${asset.name} on stage & broadcast`);
                          }
                        }}
                      >
                        {isLive ? "HIDE" : "SHOW"}
                      </button>
                      <button
                        className="p-1 rounded text-slate-500 hover:text-red-400 hover:bg-white/5 transition-colors"
                        title="Remove asset"
                        onClick={() => {
                          if (isLive) onSetMediaOverlay(null);
                          setMediaAssets((prev) => prev.filter((a) => a.id !== asset.id));
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* INK */}
      {activeTab === "inking" && (
        <div className="rp-body">
          <span className="rp-h">In-Slide Ink & Annotations</span>
          {/* Color Palette */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-bold text-slate-300">PEN COLOR</span>
            <div className="flex gap-2">
              {[
                { hex: "#38bdf8", name: "Cyan" },
                { hex: "#10b981", name: "Green" },
                { hex: "#f59e0b", name: "Amber" },
                { hex: "#ef4444", name: "Red" },
                { hex: "#ffffff", name: "White" },
              ].map((c) => (
                <button
                  key={c.hex}
                  className={`w-7 h-7 rounded-full transition-all ${
                    drawingColor === c.hex ? "ring-2 ring-white scale-110" : "opacity-80 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: c.hex }}
                  onClick={() => setDrawingColor(c.hex)}
                  title={c.name}
                />
              ))}
            </div>
          </div>

          {/* Stroke Width */}
          <div className="flex flex-col gap-1.5 mt-2">
            <span className="text-[11px] font-bold text-slate-300">STROKE WIDTH</span>
            <div className="flex gap-2">
              {[2, 4, 8].map((w) => (
                <button
                  key={w}
                  className={`flex-1 py-1 rounded text-xs font-mono font-bold transition-colors ${
                    drawingStrokeWidth === w
                      ? "bg-cyan-500 text-black"
                      : "bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                  onClick={() => setDrawingStrokeWidth(w)}
                >
                  {w}px
                </button>
              ))}
            </div>
          </div>

          {/* Educational Stamp Buttons */}
          <div className="flex flex-col gap-1.5 mt-2">
            <span className="text-[11px] font-bold text-slate-300">EDUCATIONAL STAMPS</span>
            <div className="grid grid-cols-5 gap-1.5">
              {[
                { icon: "➔", label: "Arrow" },
                { icon: "✓", label: "Check" },
                { icon: "★", label: "Star" },
                { icon: "⚠", label: "Warn" },
                { icon: "?", label: "Question" },
              ].map((st) => (
                <button
                  key={st.icon}
                  className="h-9 rounded bg-white/5 hover:bg-white/10 flex items-center justify-center text-base font-bold text-white transition-all"
                  onClick={() => handleAddStamp(st.icon)}
                  title={st.label}
                >
                  {st.icon}
                </button>
              ))}
            </div>
          </div>

          {/* Clear Ink */}
          <button
            className="mt-4 py-2 rounded-[var(--radius-md)] bg-red-500/10 hover:bg-red-500/20 text-xs font-bold text-red-400 transition-all"
            onClick={() => {
              clearStrokes();
              onNotify("Cleared All In-Slide Ink");
            }}
          >
            Clear All In-Slide Ink
          </button>
        </div>
      )}

      <div className="rp-footer">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
        </svg>
        <div className="info">
          {lastChapter ? (
            <>
              <div className="t">Last chapter · {lastChapter.label}</div>
              <div className="at">at {formatTime(lastChapter.timestamp)}</div>
            </>
          ) : (
            <div className="t" style={{ color: "var(--muted)" }}>No chapters yet</div>
          )}
        </div>
        <button type="button" className="rp-btn" onClick={handleDropChapter}>
          Add marker <span className="kbd">M</span>
        </button>
      </div>
    </aside>
  );
}

export default memo(StudioAssetBin);
