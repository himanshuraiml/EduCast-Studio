import { useEffect, useState } from "react";
import { useRecording } from "../../store/useRecording";
import { getStorageStats } from "../../services/nativeRecording";
import "./studio-chrome.css";

interface TopBroadcastBarProps {
  mode: "staging" | "live";
  onModeChange: (mode: "staging" | "live") => void;
  onStartRecord: () => void;
  onPauseRecord: () => void;
  onResumeRecord: () => void;
  onStopRecord: () => void;
  onBookmark: () => void;
  onRetake: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  micMuted: boolean;
  onUnmuteMic: () => void;
  isSpeakingWhileMuted: boolean;
  onOpenTabletCompanion?: () => void;
  isTabletConnected?: boolean;
}

function formatTimecode(totalMs: number): string {
  const totalSec = Math.floor(totalMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/** Subscribes to elapsedMs alone so the 1Hz tick doesn't re-render the whole bar. */
function ElapsedClock() {
  const elapsedMs = useRecording((s) => s.elapsedMs);
  return <>{formatTimecode(elapsedMs)}</>;
}

const svgProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  width: 16,
  height: 16,
  "aria-hidden": true,
};

/** Polls free disk space every 30s; null (hidden) until a read succeeds. */
function useDiskFreeGb(): number | null {
  const [gb, setGb] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => {
      getStorageStats()
        .then((s) => alive && setGb(Math.floor(s.free_bytes / 1e9)))
        .catch(() => alive && setGb(null));
    };
    load();
    const id = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return gb;
}

function Brand() {
  return (
    <div className="tb-brand">
      <div className="tb-brand-mark">
        <svg {...svgProps} width={15} height={15}>
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
      </div>
      <span className="tb-brand-name">EduCast Studio</span>
    </div>
  );
}

export default function TopBroadcastBar({
  mode,
  onModeChange,
  onStartRecord,
  onPauseRecord,
  onResumeRecord,
  onStopRecord,
  onBookmark,
  onRetake,
  onOpenSettings,
  onOpenShortcuts,
  micMuted,
  onUnmuteMic,
  isSpeakingWhileMuted,
  onOpenTabletCompanion,
  isTabletConnected,
}: TopBroadcastBarProps) {
  const state = useRecording((s) => s.state);
  const diskGb = useDiskFreeGb();

  const isRecording = state === "recording";
  const isPaused = state === "paused";
  const live = mode === "live";

  const utilities = (
    <>
      <button
        className={`tb-icon ${isTabletConnected ? "is-on" : ""}`}
        onClick={onOpenTabletCompanion}
        title="Connect iPad / Tablet Canvas (Apple Pencil)"
        aria-label="Tablet companion"
      >
        <svg {...svgProps}>
          <rect x="4" y="2" width="16" height="20" rx="2" ry="2" />
          <line x1="12" y1="18" x2="12.01" y2="18" />
        </svg>
        {isTabletConnected && <span className="tb-icon-dot" />}
      </button>
      <button className="tb-icon" onClick={onOpenShortcuts} title="Solo Educator Hotkeys (?)" aria-label="Keyboard shortcuts">
        <svg {...svgProps}>
          <rect x="2" y="6" width="20" height="12" rx="2" />
          <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
        </svg>
      </button>
      <button className="tb-icon" onClick={onOpenSettings} title="Preferences & Appearance" aria-label="Preferences">
        <svg {...svgProps}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
    </>
  );

  return (
    <>
      {/* Speaking while muted alert safeguard */}
      {isSpeakingWhileMuted && micMuted && (
        <div className="mic-alert-banner">
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span>You are speaking while microphone is muted!</span>
          </div>
          <button className="mic-alert-btn" onClick={onUnmuteMic}>
            Unmute Mic Now
          </button>
        </div>
      )}

      <header className={`broadcast-bar tb-bar ${live ? "is-live" : "is-staging"}`}>
        {live && isRecording && <div className="tb-rec-line" aria-hidden="true" />}

        <div className="tb-left">
          <Brand />
          {live && (
            <button
              className="tb-back"
              onClick={() => onModeChange("staging")}
              title="Pre-Flight Staging & Hardware Calibration"
              aria-label="Staging"
            >
              <svg {...svgProps} width={13} height={13}>
                <path d="M15 18l-6-6 6-6" />
              </svg>
              Back to setup
            </button>
          )}
        </div>

        {live ? (
          <div className={`tb-deck ${isRecording ? "is-recording" : isPaused ? "is-paused" : ""}`}>
            <span className="tb-pill">
              <span className="tb-pill-dot" />
              {isRecording ? "REC" : isPaused ? "PAUSED" : "STANDBY"}
            </span>
            <span className="tb-timecode tabular-nums">
              <ElapsedClock />
            </span>
            <span className="tb-sep" />
            {state === "idle" ? (
              <button className="tb-btn tb-btn-rec" onClick={onStartRecord} title="Start Program Recording (Space)" aria-label="Start recording">
                <span className="tb-rec-dot" />
                Start recording
              </button>
            ) : (
              <>
                {isPaused ? (
                  <button className="tb-btn tb-btn-raised" onClick={onResumeRecord} title="Resume Recording" aria-label="Resume recording">
                    <svg {...svgProps} width={13} height={13} fill="currentColor">
                      <polygon points="6 4 20 12 6 20 6 4" />
                    </svg>
                    Resume
                  </button>
                ) : (
                  <button className="tb-btn tb-btn-raised" onClick={onPauseRecord} title="Pause Recording" aria-label="Pause recording">
                    <svg {...svgProps} width={13} height={13} fill="currentColor" stroke="none">
                      <rect x="6" y="4" width="4" height="16" rx="1" />
                      <rect x="14" y="4" width="4" height="16" rx="1" />
                    </svg>
                    Pause
                  </button>
                )}
                <button className="tb-btn tb-btn-rec" onClick={onStopRecord} title="Finish & Stop Session" aria-label="Stop recording">
                  <svg {...svgProps} width={12} height={12} fill="currentColor" stroke="none">
                    <rect x="5" y="5" width="14" height="14" rx="2" />
                  </svg>
                  Finish
                </button>
              </>
            )}
            <span className="tb-sep" />
            <button className="tb-icon" onClick={onBookmark} title="Drop Chapter Bookmark (M)" aria-label="Add marker">
              <svg {...svgProps}>
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                <path d="M12 7v6M9 10h6" />
              </svg>
            </button>
            <button className="tb-icon" onClick={onRetake} title="Instant Retake — Rewind 20s (Cmd+R)" aria-label="Retake">
              <svg {...svgProps}>
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>
          </div>
        ) : (
          <nav className="tb-stepper" aria-label="Workflow">
            <span className="tb-step is-active" aria-current="step">
              <span className="tb-step-num">1</span>Set up
            </span>
            <span className="tb-step-line" />
            <span className="tb-step">
              <span className="tb-step-num">2</span>Record
            </span>
            <span className="tb-step-line" />
            <span className="tb-step">
              <span className="tb-step-num">3</span>Review
            </span>
          </nav>
        )}

        <div className="tb-right">
          {live && diskGb !== null && (
            <span className="tb-disk" title="Free space on the recording drive">
              <span className="tb-disk-dot" />
              <span className="tabular-nums">{diskGb} GB free</span>
            </span>
          )}
          {utilities}
        </div>
      </header>
    </>
  );
}
