import { memo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useCameras } from "../../store/useCameras";
import "./studio-chrome.css";

interface CameraSwitcherProps {
  onNotify: (message: string) => void;
}

/**
 * HUD group of "Cam N" buttons that cut the program between registered
 * cameras. Rendered only when two or more cameras are set up. Alt+1..9 are
 * the matching hotkeys (handled in SoloStudioWorkspace).
 */
function CameraSwitcher({ onNotify }: CameraSwitcherProps) {
  const { cameras, liveId, setLive } = useCameras(
    useShallow((s) => ({ cameras: s.cameras, liveId: s.liveId, setLive: s.setLive }))
  );

  if (cameras.length < 2) return null;

  return (
    <>
      <div className="hud-divider" />
      <div className="camera-switcher" role="group" aria-label="Live camera" style={{ display: "contents" }}>
        {cameras.map((cam, i) => {
          const live = cam.id === liveId;
          return (
            <button
              key={cam.id}
              className={`hud-btn cs-btn ${live ? "active cam-live is-live" : ""}`}
              aria-pressed={live}
              title={`${cam.label} (Alt+${i + 1})`}
              onClick={() => {
                if (live) return;
                void setLive(cam.id);
                onNotify(`Live Camera: ${cam.label}`);
              }}
            >
              <span>{`Cam ${i + 1}`}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

export default memo(CameraSwitcher);
