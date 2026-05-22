export type LayoutId = 1 | 2 | 3 | 4 | 5 | 6;

export interface Layout {
  id: LayoutId;
  name: string;
  icon: string;
  description: string;
}

export type RecordingState = "idle" | "recording" | "paused";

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
  watermarkAnchor: "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center";
  watermarkOpacity: number;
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

export interface CameraSource {
  deviceId: string;
  label: string;
  stream: MediaStream | null;
  active: boolean;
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
}
