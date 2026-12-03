import { useEffect, useState } from "react";
import NativeStagePreview from "./components/preview/NativeStagePreview";
import { startNativeRecording, stopNativeRecording, type RecordingResult } from "./services/nativeRecording";
import { listCameraDevices, setCameraSource, type CameraDevice } from "./services/nativeDevices";
import { Key, Deck, Tally, Tag } from "./components/primitives";
import { useDrawing } from "./store/useDrawing";

/**
 * Phase 1/2 manual verification harness, dev-only: `npm run tauri dev` then
 * visit ?native-preview. Exercises the real libobs screen(+camera+audio)
 * recording pipeline end to end inside the actual Tauri window (native
 * surface embedding needs a real NSWindow — this can't run in a plain
 * browser tab).
 *
 * Delete once Phase 3's real screen 02 (Recording) supersedes it.
 */
export default function NativePreviewCheck() {
  const [recording, setRecording] = useState(false);
  const [result, setResult] = useState<RecordingResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [activeCamera, setActiveCamera] = useState<string | null>(null);

  useEffect(() => {
    listCameraDevices().then(setCameras).catch((err) => setError(String(err)));
  }, []);

  const toggleCamera = async (uid: string) => {
    const next = activeCamera === uid ? null : uid;
    try {
      await setCameraSource(next);
      setActiveCamera(next);
    } catch (err) {
      setError(String(err));
    }
  };

  const start = async () => {
    setError(null);
    setResult(null);
    try {
      await startNativeRecording(`native-check-${Date.now()}`);
      setRecording(true);
    } catch (err) {
      setError(String(err));
    }
  };

  const stop = async () => {
    try {
      const r = await stopNativeRecording();
      setResult(r);
    } catch (err) {
      setError(String(err));
    } finally {
      setRecording(false);
    }
  };

  // ?native-preview=auto drives start -> wait -> stop without any UI
  // interaction, for headless verification runs where nothing can click the
  // native window.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("native-preview") !== "auto") return;
    let cancelled = false;
    (async () => {
      await new Promise((r) => setTimeout(r, 1500)); // let Stage attach first
      if (cancelled) return;
      const cams = await listCameraDevices().catch(() => []);
      if (cams[0]) await toggleCamera(cams[0].unique_id).catch(() => {});
      await start();
      await new Promise((r) => setTimeout(r, 1000));
      if (cancelled) return;
      // Exercise the native stroke-sync path (useDrawing -> updateNativeStrokes
      // -> obs/strokes.rs) without needing real pointer input on the window.
      const drawing = useDrawing.getState();
      drawing.setEnabled(true);
      drawing.setColor("#39ff14");
      drawing.setStrokeWidth(12);
      drawing.startStroke({ x: 0.2, y: 0.5 });
      drawing.appendPoint({ x: 0.5, y: 0.2 });
      drawing.appendPoint({ x: 0.8, y: 0.5 });
      drawing.endStroke();
      await new Promise((r) => setTimeout(r, 3000));
      if (cancelled) return;
      await stop();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--g0)] text-[var(--t0)] font-[var(--font-ui)]">
      <Deck>
        <Tally state={recording ? "live" : "off"} />
        {!recording ? (
          <Key variant="primary" onClick={start}>Start screen recording</Key>
        ) : (
          <Key variant="stop" onClick={stop}>Stop</Key>
        )}
        {cameras.map((cam) => (
          <Tag key={cam.unique_id} on={activeCamera === cam.unique_id} onClick={() => toggleCamera(cam.unique_id)}>
            {cam.name}
          </Tag>
        ))}
        <div className="flex-1" />
        {result && (
          <span className="font-[var(--font-mono)] text-xs text-[var(--t2)]">
            {result.duration_ms.toFixed(0)}ms · {result.frame_count} frames · {result.program_path}
          </span>
        )}
        {error && <span className="font-[var(--font-mono)] text-xs text-[var(--tally)]">{error}</span>}
      </Deck>
      <div className="relative flex-1 min-h-0">
        <NativeStagePreview />
      </div>
    </div>
  );
}
