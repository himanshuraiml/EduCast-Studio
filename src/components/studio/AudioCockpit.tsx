import { memo, useState, useCallback } from "react";
import { useShallow } from "zustand/react/shallow";
import AudioMixer from "../audio/AudioMixer";
import { setAudioDsp, setVoiceClarity } from "../../services/nativeDevices";
import { useStudioSetup } from "../../store/useStudioSetup";
import { useLayout, type SpeakerPosition } from "../../store/useLayout";
import "./studio-chrome.css";

const POSITION_LABEL: Record<SpeakerPosition, string> = {
  "bottom-right": "Bottom right",
  "bottom-left": "Bottom left",
  "top-right": "Top right",
  "top-left": "Top left",
};

function Switch({
  on,
  onToggle,
  label,
  disabled,
  title,
}: {
  on: boolean;
  onToggle?: () => void;
  label: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={title}
      disabled={disabled}
      className={`ac-switch ${on ? "is-on" : ""}`}
      onClick={onToggle}
    >
      <span className="ac-switch-knob" />
    </button>
  );
}

interface AudioCockpitProps {
  onToggleMicMute: () => void;
  onOpenSourceModal: () => void;
  onNotify: (message: string) => void;
}

function AudioCockpit({
  onToggleMicMute,
  onOpenSourceModal,
  onNotify,
}: AudioCockpitProps) {
  const { selectedScreenLabel, selectedTargetKind, noiseSuppression, setNoiseSuppression } = useStudioSetup(
    useShallow((s) => ({
      selectedScreenLabel: s.selectedScreenLabel,
      selectedTargetKind: s.selectedTargetKind,
      noiseSuppression: s.noiseSuppression,
      setNoiseSuppression: s.setNoiseSuppression,
    }))
  );
  const { speakerShape, speakerPosition, setSpeakerShape, setSpeakerPosition } = useLayout(
    useShallow((s) => ({
      speakerShape: s.speakerShape,
      speakerPosition: s.speakerPosition,
      setSpeakerShape: s.setSpeakerShape,
      setSpeakerPosition: s.setSpeakerPosition,
    }))
  );

  // Enhancement toggles
  const [noiseShield, setNoiseShield] = useState(noiseSuppression);
  const [voiceClarity, setVoiceClarityOn] = useState(false);

  // Handle Noise Shield
  const handleToggleNoiseShield = useCallback(async () => {
    const next = !noiseShield;
    setNoiseShield(next);
    setNoiseSuppression(next);
    try {
      await setAudioDsp(next, true);
    } catch {
      // preview
    }
    onNotify(next ? "AI Noise Shield Engaged (RNNoise)" : "Noise Shield Disabled");
  }, [noiseShield, setNoiseSuppression, onNotify]);

  // Handle Voice Clarity
  const handleToggleVoiceClarity = useCallback(async () => {
    const next = !voiceClarity;
    setVoiceClarityOn(next);
    try {
      await setVoiceClarity(next);
    } catch {
      // preview
    }
    onNotify(next ? "Voice Clarity Engaged (Warm Studio EQ)" : "Voice Clarity Disabled");
  }, [voiceClarity, onNotify]);

  const shapes = [
    { id: "circle", label: "Circle", icon: <circle cx="12" cy="12" r="8" /> },
    { id: "square", label: "Rounded", icon: <rect x="4" y="4" width="16" height="16" rx="4" /> },
    { id: "rect", label: "Wide", icon: <rect x="2.5" y="6.5" width="19" height="11" rx="2" /> },
  ] as const;
  const corners = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;

  return (
    <aside className="panel-left ac-rail">
      <section className="ac-section">
        <h3 className="ac-heading">Audio</h3>
        <AudioMixer onToggleMicMute={onToggleMicMute} />
      </section>

      <section className="ac-section">
        <h3 className="ac-heading">Enhancements</h3>
        <div className="ac-row">
          <div className="ac-row-text">
            <div className="ac-row-name">Noise shield</div>
            <div className="ac-row-desc">Removes fan and AC hum</div>
          </div>
          <Switch on={noiseShield} onToggle={handleToggleNoiseShield} label="Noise shield" />
        </div>
        <div className="ac-row">
          <div className="ac-row-text">
            <div className="ac-row-name">Voice clarity</div>
            <div className="ac-row-desc">Warm studio EQ</div>
          </div>
          <Switch on={voiceClarity} onToggle={handleToggleVoiceClarity} label="Voice clarity" />
        </div>
        {/* Backend stubs only: no blur/segmentation or gaze models yet */}
        <div className="ac-row is-soon" title="Coming soon">
          <div className="ac-row-text">
            <div className="ac-row-name">Camera bokeh</div>
            <div className="ac-row-desc">Coming soon</div>
          </div>
          <Switch on={false} disabled label="Camera bokeh" />
        </div>
        <div className="ac-row is-soon" title="Coming soon">
          <div className="ac-row-text">
            <div className="ac-row-name">Eye contact</div>
            <div className="ac-row-desc">Coming soon</div>
          </div>
          <Switch on={false} disabled label="Eye contact" />
        </div>
      </section>

      <section className="ac-section">
        <h3 className="ac-heading">Camera</h3>
        <div className="ac-camera">
          <div className="ac-seg" role="group" aria-label="Camera shape">
            {shapes.map((sh) => (
              <button
                key={sh.id}
                type="button"
                className={speakerShape === sh.id ? "is-active" : ""}
                aria-pressed={speakerShape === sh.id}
                title={sh.label}
                aria-label={sh.label}
                onClick={() => {
                  setSpeakerShape(sh.id);
                  onNotify(`Speaker Face: ${sh.label}`);
                }}
              >
                <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
                  {sh.icon}
                </svg>
              </button>
            ))}
          </div>
          <div className="ac-minimap" role="group" aria-label="Camera position">
            {corners.map((c) => (
              <button
                key={c}
                type="button"
                className={speakerPosition === c ? "is-active" : ""}
                aria-pressed={speakerPosition === c}
                title={`Move PiP to ${c.replace("-", " ")}`}
                aria-label={`Move PiP to ${c.replace("-", " ")}`}
                onClick={() => {
                  setSpeakerPosition(c);
                  onNotify(`Speaker Position: ${c.replace("-", " ")}`);
                }}
              >
                {speakerPosition === c && <span className="ac-minimap-dot" />}
              </button>
            ))}
          </div>
        </div>
        <div className="ac-hint">{POSITION_LABEL[speakerPosition]} · drag on stage to move</div>
      </section>

      <section className="ac-section">
        <h3 className="ac-heading">Capturing</h3>
        <div className="ac-capture">
          <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="2" y="3" width="20" height="14" rx="2" />
            <path d="M8 21h8M12 17v4" />
          </svg>
          <div className="ac-capture-text">
            <div className="ac-capture-name truncate">{selectedScreenLabel.split(" · ")[0]}</div>
            <div className="ac-capture-meta">{selectedTargetKind === "display" ? "Display" : "Window"}</div>
          </div>
          <button type="button" className="ac-link" onClick={onOpenSourceModal} title="Switch active display or window">
            Switch
          </button>
        </div>
      </section>
    </aside>
  );
}

export default memo(AudioCockpit);
