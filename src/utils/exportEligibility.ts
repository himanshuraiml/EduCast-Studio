/**
 * Mirrors the Rust `will_stream_copy` predicate in
 * src-tauri/src/commands/export.rs so the UI can show an accurate
 * "Stream copy" vs "Re-composite" badge before an export is kicked off.
 * Keep this in lockstep with that function.
 */
export interface StreamCopyEligibility {
  exportMode: "quick" | "refine";
  normalizeAudio: boolean;
  watermarkPath?: string | null;
  captionsPath?: string | null;
  micVolume?: number | null;
  systemVolume?: number | null;
}

export function willStreamCopy(opts: StreamCopyEligibility): boolean {
  const noVolumeRebalance =
    (opts.micVolume == null || Math.abs(opts.micVolume) <= 0.01) &&
    (opts.systemVolume == null || Math.abs(opts.systemVolume) <= 0.01);

  return (
    opts.exportMode === "quick" &&
    !opts.normalizeAudio &&
    !opts.watermarkPath &&
    !opts.captionsPath &&
    noVolumeRebalance
  );
}
