export type LayoutId = 1 | 2 | 3 | 4 | 5 | 6;

export interface Layout {
  id: LayoutId;
  name: string;
  icon: string;
  description: string;
}

export type RecordingState = "idle" | "recording" | "paused" | "reviewing";

export interface VideoSegment {
  id: string;
  startMs: number;
  endMs: number;
  deleted: boolean;
}

export interface ChapterMarker {
  id: string;
  timestamp: number; // ms from recording start
  label: string;
}

export interface DeviceInfo {
  deviceId: string;
  label: string;
  kind: MediaDeviceKind;
}

export interface CaptionLine {
  id: string;
  text: string;
  startMs: number;
  endMs?: number;
  isFinal: boolean;
}

export interface BrandingConfig {
  watermarkUrl?: string;
  /** Real filesystem path to the logo file (Tauri only) — what libobs's
   *  image_source and FFmpeg's watermark overlay actually read. `watermarkUrl`
   *  above is a blob: URL used only for in-app preview and is not usable by
   *  either the compositor or the export sidecar. */
  watermarkPath?: string;
  watermarkAnchor: "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center";
  watermarkOpacity: number;
  watermarkScale?: number;
  lowerThirdText?: string;
  lowerThirdSubtext?: string;
  lowerThirdStyle: "minimal" | "bold" | "gradient";
  lowerThirdVisible: boolean;
}

export interface ExportOptions {
  format: "mp4" | "webm";
  resolution: "720p" | "1080p";
  fps: 30 | 60;
  includeChapters: boolean;
  includeCaptions: boolean;
  branding: BrandingConfig;
}

export interface RecordingSession {
  id: string;
  startedAt: number;
  chunkPaths: string[];
  layoutId: LayoutId;
  chapters: ChapterMarker[];
  captions: CaptionLine[];
}

export interface WhisperModel {
  id: string;
  name: string;
  sizeMb: number;
  languages: string[];
  downloaded: boolean;
  downloading: boolean;
  progress: number;
}

/** A libobs camera input registered with the native compositor (list_camera_inputs). */
export interface CameraInputInfo {
  /** Camera device unique id (same value as CameraDevice.unique_id). */
  id: string;
  label: string;
  /** True for the camera currently composited into the program. */
  live: boolean;
  index: number;
}

/** A libobs audio input on the native mixer (list_audio_inputs). */
export interface AudioInputInfo {
  /** "mic" and "system" are built in; extras get generated ids. */
  id: string;
  kind: "mic" | "system" | "app";
  label: string;
  device_uid?: string | null;
  /** Linear multiplier 0..1 (the UI fader maps p -> p^3). */
  volume: number;
  muted: boolean;
  track?: number | null;
}

export interface AudioLevel {
  id: string;
  level: number;
  db: number;
}

export interface TeleprompterConfig {
  speed: number;       // 1–10
  opacity: number;     // 0.1–0.9
  fontSize: number;    // 14–48
  mirrored: boolean;
  visible: boolean;
  fontFamily?: "sans" | "serif" | "mono";
  lineSpacing?: "normal" | "loose" | "double";
  alignment?: "left" | "center";
  centerFocusHighlight?: boolean;
  readingMarginGuide?: boolean;
  readingCueColor?: string;
  autoPause?: boolean;
  sensitivity?: number;
  pauseThreshold?: number;
  scrollPlaying?: boolean;
}

export interface OverlayItem {
  id: string;
  url: string;
  name: string;
  startMs: number;
  endMs: number;
  x: number; // 0 to 1
  y: number; // 0 to 1
  w: number; // 0 to 1
  h: number; // 0 to 1
  opacity: number;
  type: "image" | "animation";
}

export interface SlideMarker {
  id: string;
  slideIndex: number;
  timestamp: number; // startMs
  endMs: number;     // endMs — slide is shown from timestamp → endMs
  title: string;
}


export interface Rect {
  x: number; // 0 to 1
  y: number; // 0 to 1
  w: number; // 0 to 1
  h: number; // 0 to 1
}

export interface SceneItem {
  source: "screen" | "camera";
  srcRect: Rect;
  dstRect: Rect;
}

export interface SpatialBlock {
  id: string;
  startMs: number;
  endMs: number;
  items: SceneItem[];
  easeMs?: number;
  layoutId?: LayoutId;
}

export interface StrokePoint {
  x: number; // 0 to 1
  y: number; // 0 to 1
  pressure?: number; // 0 to 1 (stylus pressure)
}

export interface Stroke {
  id: string;
  startMs: number;
  endMs: number | null;
  color: string;
  width: number;
  points: StrokePoint[];
}

export interface LayoutBlock {
  id: string;
  layoutId: LayoutId;
  startMs: number;
  endMs: number;
}

export interface QuizOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface QuizCheckpoint {
  id: string;
  timestampMs: number;
  title: string;
  question: string;
  type: "multiple-choice" | "true-false";
  options: QuizOption[];
  explanation?: string;
  requireCorrect: boolean;
  allowRetry: boolean;
}

export interface DetectedSilence {
  id: string;
  startMs: number;
  endMs: number;
  durationMs: number;
}

export interface StorageStats {
  free_bytes: number;
  total_bytes: number;
  program_rate_bps: number;
  raw_screen_rate_bps: number;
  raw_camera_rate_bps: number;
  estimated_hours_with_raw: number;
  estimated_hours_program_only: number;
}

export interface RecordingResult {
  session_id: string;
  session_dir: string;
  program_path: string;
  screen_raw_path?: string | null;
  camera_raw_path?: string | null;
  duration_ms: number;
  frame_count: number;
  has_raw_sources: boolean;
  raw_capture_requested: boolean;
  path?: string;
}

export interface SessionManifest {
  session_id: string;
  created_at: string;
  duration_ms: number;
  frame_count: number;
  capture_raw: boolean;
  program_file: string;
  screen_raw_file?: string | null;
  camera_raw_file?: string | null;
  screen_raw_drift_ms?: number | null;
  camera_raw_drift_ms?: number | null;
}

