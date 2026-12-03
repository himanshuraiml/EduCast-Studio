import { useCallback, useEffect, useRef } from "react";
import { Stage, type StageRegion } from "../primitives";
import { initRecordingEngine, resizeStage } from "../../services/nativeRecording";
import { setPreviewVisible, applySceneLayout, setCameraShape } from "../../services/nativeDevices";
import { useLayout, getPresetItems } from "../../store/useLayout";
import { useAudioMixer } from "../../store/useAudioMixer";

/**
 * Wires Stage's region-reporting contract to the libobs engine — the native
 * preview surface that replaced the old 2D-canvas compositor
 * (`PreviewCanvas`, retired) as of doc/studio_architecture_plan.md Phase 3.
 */
interface NativeStagePreviewProps {
  /** Forwarded to Stage — bump on every Region Zoom transform change. */
  recomputeSignal?: unknown;
}

export default function NativeStagePreview({ recomputeSignal }: NativeStagePreviewProps) {
  const attached = useRef(false);

  const lastSent = useRef<string | null>(null);
  const inFlight = useRef(false);
  const pending = useRef<StageRegion | null>(null);

  const sendRegion = useCallback((region: StageRegion) => {
    const isInit = !attached.current;
    const call = isInit ? initRecordingEngine : resizeStage;
    attached.current = true;
    inFlight.current = true;
    call(region)
      .then(() => {
        // Layout/shape changes are applied by useLayout's own actions; only
        // the initial attach needs the scene pushed here.
        if (!isInit) return;
        setPreviewVisible(true).catch(() => {});
        void useAudioMixer.getState().refresh();
        const { activeLayout, zoomLevel, speakerShape, speakerPosition } = useLayout.getState();
        const items = getPresetItems(activeLayout, zoomLevel, speakerShape, speakerPosition);
        setCameraShape(speakerShape).catch(() => {});
        applySceneLayout(items).catch(() => {});
      })
      .catch((err) => {
        console.error("[NativeStagePreview]", err);
      })
      .finally(() => {
        inFlight.current = false;
        const next = pending.current;
        pending.current = null;
        if (next) sendRegion(next);
      });
  }, []);

  const handleRegionChange = useCallback(
    (region: StageRegion) => {
      const key = `${Math.round(region.x)}:${Math.round(region.y)}:${Math.round(region.w)}:${Math.round(region.h)}`;
      if (key === lastSent.current) return;
      lastSent.current = key;
      if (inFlight.current) {
        pending.current = region;
        return;
      }
      sendRegion(region);
    },
    [sendRegion],
  );

  // Ensure native preview is set visible on mount and hidden on unmount
  useEffect(() => {
    setPreviewVisible(true).catch(() => {});
    return () => {
      if (attached.current) {
        setPreviewVisible(false).catch((err) => {
          console.error("[NativeStagePreview] failed to hide on unmount", err);
        });
      }
    };
  }, []);

  return (
    <Stage
      onRegionChange={handleRegionChange}
      recomputeSignal={recomputeSignal}
      placeholder={
        <div className="flex items-center justify-center h-full text-[var(--t3)] font-[var(--font-mono)] text-xs">
          attaching native preview…
        </div>
      }
    />
  );
}
