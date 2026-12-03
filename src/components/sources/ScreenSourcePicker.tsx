import { useState, useEffect, useCallback, useMemo } from "react";
import {
  listCaptureTargets,
  setScreenSource,
  type CaptureTarget,
} from "../../services/nativeDevices";
import { Tag } from "../primitives";
import { useLayout } from "../../store/useLayout";

interface Props {
  selectedId?: string;
  selectedKind?: "display" | "window";
  onSelect?: (target: CaptureTarget) => void;
  compact?: boolean;
}

export default function ScreenSourcePicker({
  selectedId = "0",
  selectedKind = "display",
  onSelect,
  compact = false,
}: Props) {
  const [targets, setTargets] = useState<CaptureTarget[]>([]);
  const [loading, setLoading] = useState(false);
  const [category, setCategory] = useState<"all" | "display" | "window" | "presentation">("all");
  const [search, setSearch] = useState("");
  const [currentId, setCurrentId] = useState(selectedId);
  const [currentKind, setCurrentKind] = useState<"display" | "window">(selectedKind);
  const { screenFitMode, setScreenFitMode } = useLayout();

  const fetchTargets = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listCaptureTargets();
      if (list && list.length > 0) {
        setTargets(list);
      }
    } catch (err) {
      console.warn("[ScreenSourcePicker] listCaptureTargets failed:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTargets();
  }, [fetchTargets]);

  useEffect(() => {
    setCurrentId(selectedId);
    setCurrentKind(selectedKind);
  }, [selectedId, selectedKind]);

  const handleSelect = async (target: CaptureTarget) => {
    setCurrentId(target.id);
    setCurrentKind(target.kind);
    try {
      await setScreenSource(target.kind, target.id);
    } catch (e) {
      console.warn("[ScreenSourcePicker] setScreenSource error:", e);
    }
    onSelect?.(target);
  };

  const filteredTargets = useMemo(() => {
    return targets.filter((t) => {
      if (category === "display" && t.kind !== "display") return false;
      if (category === "window" && (t.kind !== "window" || t.is_presentation)) return false;
      if (category === "presentation" && !t.is_presentation) return false;
      if (search.trim()) {
        const query = search.toLowerCase();
        const matchName = t.name.toLowerCase().includes(query);
        const matchApp = t.app_name?.toLowerCase().includes(query) ?? false;
        if (!matchName && !matchApp) return false;
      }
      return true;
    });
  }, [targets, category, search]);

  const presentationCount = useMemo(() => targets.filter((t) => t.is_presentation).length, [targets]);
  const windowCount = useMemo(() => targets.filter((t) => t.kind === "window" && !t.is_presentation).length, [targets]);
  const displayCount = useMemo(() => targets.filter((t) => t.kind === "display").length, [targets]);
  const detectedPresentation = useMemo(() => targets.find((t) => t.is_presentation), [targets]);

  return (
    <div className="flex flex-col gap-2.5">
      {/* Auto-detected presentation prompt banner */}
      {detectedPresentation && currentId !== detectedPresentation.id && (
        <div className="flex items-center justify-between p-2 rounded border border-amber-500/30 bg-amber-500/10 text-amber-500 text-xs">
          <div className="flex items-center gap-2 min-w-0 pr-2">
            <span className="text-base shrink-0">📊</span>
            <div className="flex flex-col min-w-0">
              <span className="font-semibold truncate">
                Detected: {detectedPresentation.name}
              </span>
              <span className="text-[10px] opacity-80 truncate">
                Bind capture directly to PowerPoint presentation window
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleSelect(detectedPresentation)}
            className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-amber-950 font-semibold text-[11px] shrink-0 transition"
          >
            Capture PPT
          </button>
        </div>
      )}

      {/* Category Tabs & Refresh */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Tag on={category === "all"} onClick={() => setCategory("all")}>
            All ({targets.length})
          </Tag>
          <Tag on={category === "presentation"} onClick={() => setCategory("presentation")}>
            Slides / PPT ({presentationCount})
          </Tag>
          <Tag on={category === "window"} onClick={() => setCategory("window")}>
            Windows ({windowCount})
          </Tag>
          <Tag on={category === "display"} onClick={() => setCategory("display")}>
            Displays ({displayCount})
          </Tag>
        </div>

        <button
          type="button"
          onClick={fetchTargets}
          disabled={loading}
          className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border border-[var(--ln)] bg-[var(--g2)] hover:bg-[var(--g3)] text-[var(--t2)] hover:text-[var(--t0)] transition"
          title="Rescan open windows and displays"
        >
          <span className={loading ? "animate-spin" : ""}>↻</span>
          <span>{loading ? "Scanning…" : "Refresh"}</span>
        </button>
      </div>

      {/* Canvas Scaling (Fill Area vs Fit Inside) */}
      <div className="flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--ln)] bg-[var(--g1)] text-xs">
        <div className="flex flex-col gap-0.5">
          <span className="text-[var(--t0)] font-medium text-[11px]">
            Aspect Scaling: {screenFitMode === "fill" ? "Fill All Space" : "Fit Inside"}
          </span>
          <span className="text-[10px] text-[var(--t3)]">
            {screenFitMode === "fill"
              ? "Scales naturally to fill entire 16:9 canvas without black borders (no stretching)"
              : "Fits inside window preserving original borders (may show letterbox/pillarbox)"}
          </span>
        </div>
        <div className="flex items-center gap-1 bg-[var(--g2)] p-0.5 rounded border border-[var(--ln)] shrink-0">
          <button
            type="button"
            onClick={() => setScreenFitMode("fill")}
            className={`px-2.5 py-1 rounded text-[11px] font-semibold transition ${
              screenFitMode === "fill"
                ? "bg-[var(--sel)] text-white shadow-sm"
                : "text-[var(--t2)] hover:text-[var(--t0)]"
            }`}
            title="Proportionally scales to fill all available area with zero black bars"
          >
            Fill (No Black Bars)
          </button>
          <button
            type="button"
            onClick={() => setScreenFitMode("fit")}
            className={`px-2.5 py-1 rounded text-[11px] font-semibold transition ${
              screenFitMode === "fit"
                ? "bg-[var(--sel)] text-white shadow-sm"
                : "text-[var(--t2)] hover:text-[var(--t0)]"
            }`}
            title="Fits completely inside canvas with letterbox bars"
          >
            Fit (Letterbox)
          </button>
        </div>
      </div>

      {/* Filter search bar */}
      <div className="relative">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by app or window title (e.g. PowerPoint, Keynote, Chrome)…"
          className="w-full px-2.5 py-1.5 rounded border border-[var(--ln)] bg-[var(--g1)] text-xs text-[var(--t0)] placeholder-[var(--t3)] focus:outline-none focus:border-[var(--sel)]"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-[var(--t3)] hover:text-[var(--t1)]"
          >
            ✕
          </button>
        )}
      </div>

      {/* Targets Scrollable List */}
      <div
        className={`flex flex-col gap-1.5 overflow-y-auto border border-[var(--ln)] rounded p-1.5 bg-[var(--g0)] ${
          compact ? "max-h-56" : "max-h-72"
        }`}
      >
        {filteredTargets.length === 0 ? (
          <div className="p-4 text-center text-xs text-[var(--t3)] font-mono">
            {loading ? "Discovering windows and displays…" : "No matching sources found. Click Refresh to re-scan."}
          </div>
        ) : (
          filteredTargets.map((target) => {
            const isSelected = currentId === target.id && currentKind === target.kind;
            return (
              <div
                key={`${target.kind}-${target.id}`}
                onClick={() => handleSelect(target)}
                className={`flex items-center justify-between p-2 rounded border text-xs cursor-pointer transition-colors ${
                  isSelected
                    ? "border-[var(--sel)] bg-[var(--sel-w)] text-[var(--t0)] shadow-sm"
                    : "border-[var(--ln)] hover:border-[var(--ln2)] bg-[var(--g2)] text-[var(--t1)]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 pr-2">
                  <span className="text-base shrink-0">
                    {target.kind === "display" ? "🖥️" : target.is_presentation ? "📊" : "🪟"}
                  </span>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold truncate text-[12px]">{target.name}</span>
                      {target.is_presentation && (
                        <span className="px-1 py-0.2 rounded text-[9px] font-mono bg-amber-500/15 border border-amber-500/30 text-amber-500 font-bold shrink-0">
                          PPT / SLIDES
                        </span>
                      )}
                    </div>
                    {target.kind === "display" && (
                      <span className="text-[10px] text-[var(--t3)] font-mono truncate">
                        Full screen · Excludes EduCast window to prevent recursive mirrors
                      </span>
                    )}
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-1.5">
                  <span
                    className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center text-[8px] font-bold ${
                      isSelected
                        ? "border-[var(--sel)] bg-[var(--sel)] text-[var(--on-sel)]"
                        : "border-[var(--ln2)] bg-[var(--g1)] text-transparent"
                    }`}
                  >
                    ✓
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
