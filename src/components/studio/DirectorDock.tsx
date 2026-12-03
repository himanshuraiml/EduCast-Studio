import { useCallback } from "react";
import { useLayout } from "../../store/useLayout";
import type { LayoutId } from "../../types";

interface DirectorDockProps {
  onNotify: (message: string) => void;
}

interface PresetOption {
  id: LayoutId;
  key: string;
  name: string;
  preview: React.ReactNode;
}

export default function DirectorDock({
  onNotify,
}: DirectorDockProps) {
  const { activeLayout, setLayout } = useLayout();

  const handleSelectPreset = useCallback(
    (presetId: LayoutId, name: string, key: string) => {
      setLayout(presetId);
      onNotify(`Switched to [${key}] ${name}`);
    },
    [setLayout, onNotify]
  );

  const sh = (w: number, h: number, extra?: React.CSSProperties) => (
    <span className="sh" style={{ width: w, height: h, ...extra }} />
  );
  const PRESETS: PresetOption[] = [
    {
      id: 1,
      key: "1",
      name: "Slides + PiP",
      preview: (
        <div className="scene-thumb">
          {sh(64, 34)}
          {sh(14, 14, { borderRadius: "50%", position: "absolute", right: 22, bottom: 6 })}
        </div>
      ),
    },
    {
      id: 3,
      key: "2",
      name: "Speaker Focus",
      preview: <div className="scene-thumb">{sh(22, 22, { borderRadius: "50%" })}</div>,
    },
    {
      id: 2,
      key: "3",
      name: "Code Walkthrough",
      preview: (
        <div className="scene-thumb">
          {sh(46, 34)}
          {sh(22, 34)}
        </div>
      ),
    },
    {
      id: 6,
      key: "4",
      name: "Chalkboard",
      preview: (
        <div className="scene-thumb">
          {sh(70, 34, { background: "transparent", border: "1px dashed var(--faint)" })}
        </div>
      ),
    },
  ];

  return (
    <footer className="director-dock">
      <div className="director-presets">
        {PRESETS.map((p) => {
          const isActive = activeLayout === p.id;
          return (
            <button
              type="button"
              key={p.id}
              className={`scene-card ${isActive ? "is-active" : ""}`}
              onClick={() => handleSelectPreset(p.id, p.name, p.key)}
              title={`Press ${p.key}`}
            >
              {p.preview}
              <div className="scene-label">
                <span className="scene-name">{p.name}</span>
                <span className="scene-key">{p.key}</span>
              </div>
            </button>
          );
        })}
      </div>
    </footer>
  );
}
