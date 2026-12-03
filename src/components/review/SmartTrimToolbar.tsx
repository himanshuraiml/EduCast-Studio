import { useState } from "react";
import { useRecording } from "../../store/useRecording";
import { detectSilencesFromBlob } from "../../services/silenceDetector";

interface SmartTrimToolbarProps {
  onSilenceCutApplied?: () => void;
}

export default function SmartTrimToolbar({ onSilenceCutApplied }: SmartTrimToolbarProps) {
  const {
    recordingBlob,
    detectedSilences,
    setDetectedSilences,
    applySilenceCuts,
  } = useRecording();

  const [scanning, setScanning] = useState(false);
  const [sensitivity, setSensitivity] = useState<"standard" | "tight" | "loose">("standard");

  const totalSilenceMs = detectedSilences.reduce((acc, s) => acc + s.durationMs, 0);

  const handleScan = async () => {
    if (!recordingBlob) return;
    setScanning(true);

    try {
      let thresholdDb = -38;
      let minDurationMs = 800;

      if (sensitivity === "tight") {
        thresholdDb = -34;
        minDurationMs = 600;
      } else if (sensitivity === "loose") {
        thresholdDb = -42;
        minDurationMs = 1200;
      }

      const silences = await detectSilencesFromBlob(recordingBlob, {
        thresholdDb,
        minDurationMs,
        paddingMs: 80,
      });

      setDetectedSilences(silences);
    } catch (err) {
      console.error("Silence scan failed:", err);
    } finally {
      setScanning(false);
    }
  };

  const handleApplyAll = () => {
    applySilenceCuts();
    setDetectedSilences([]);
    onSilenceCutApplied?.();
  };

  const handleClear = () => {
    setDetectedSilences([]);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-900/90 border border-slate-800 rounded-xl text-xs text-slate-200">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5 font-medium text-slate-300">
          <svg className="w-4 h-4 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 100-6 3 3 0 000 6z" />
          </svg>
          <span>AI Smart-Trim</span>
        </div>

        <div className="flex items-center gap-1 bg-slate-800/80 rounded-lg p-0.5 border border-slate-700/60 text-[11px]">
          <button
            type="button"
            onClick={() => setSensitivity("loose")}
            className={`px-2 py-0.5 rounded transition ${
              sensitivity === "loose" ? "bg-indigo-600 text-white font-medium shadow" : "text-slate-400 hover:text-slate-200"
            }`}
            title="Only remove long dead-air (>1.2s)"
          >
            Relaxed
          </button>
          <button
            type="button"
            onClick={() => setSensitivity("standard")}
            className={`px-2 py-0.5 rounded transition ${
              sensitivity === "standard" ? "bg-indigo-600 text-white font-medium shadow" : "text-slate-400 hover:text-slate-200"
            }`}
            title="Balanced silence removal (>0.8s)"
          >
            Standard
          </button>
          <button
            type="button"
            onClick={() => setSensitivity("tight")}
            className={`px-2 py-0.5 rounded transition ${
              sensitivity === "tight" ? "bg-indigo-600 text-white font-medium shadow" : "text-slate-400 hover:text-slate-200"
            }`}
            title="Aggressive cut of short pauses (>0.6s)"
          >
            Tight
          </button>
        </div>

        <button
          type="button"
          disabled={scanning || !recordingBlob}
          onClick={handleScan}
          className="flex items-center gap-1.5 px-3 py-1 bg-indigo-600/80 hover:bg-indigo-600 disabled:opacity-50 text-white rounded-lg transition font-medium shadow-sm"
        >
          {scanning ? (
            <>
              <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              <span>Analyzing Audio...</span>
            </>
          ) : (
            <>
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <span>Auto-Detect Silences</span>
            </>
          )}
        </button>
      </div>

      {detectedSilences.length > 0 && (
        <div className="flex items-center gap-3 animate-in fade-in slide-in-from-right-4 duration-200">
          <div className="text-slate-300">
            Found <span className="font-semibold text-amber-400">{detectedSilences.length}</span> pauses (
            <span className="font-medium text-amber-300">{(totalSilenceMs / 1000).toFixed(1)}s</span> dead air)
          </div>
          <button
            type="button"
            onClick={handleApplyAll}
            className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-amber-950 font-semibold rounded-lg shadow-sm transition flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.121 14.121L19 19m-7-7l7-7m-7 7l-2.879 2.879M12 12L9.121 9.121m0 5.758a3 3 0 10-4.243-4.243 3 3 0 004.243 4.243z" />
            </svg>
            <span>Cut All Silences</span>
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="text-slate-400 hover:text-slate-200 px-1.5 py-1 rounded transition"
            title="Dismiss suggestions"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
