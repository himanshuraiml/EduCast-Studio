import type { LayoutId, Stroke, StrokePoint } from "./index";

export type CompanionTool = "pen" | "highlighter" | "eraser" | "laser";

export type CompanionInboundMessage =
  | { type: "STROKE_START"; point: StrokePoint; color: string; width: number; tool: CompanionTool }
  | { type: "STROKE_POINTS"; points: StrokePoint[] }
  | { type: "STROKE_END" }
  | { type: "STROKE_UNDO" }
  | { type: "STROKE_CLEAR" }
  | { type: "SLIDE_NAV"; dir: "next" | "prev" }
  | { type: "LAYOUT_SELECT"; layoutId: LayoutId }
  | { type: "LASER_MOVE"; point: StrokePoint | null }
  | { type: "HEARTBEAT_PING"; clientTime: number; deviceName?: string }
  | { type: "CONNECT_REQUEST"; deviceName: string }
  | { type: "REFRESH_SCREEN_REQUEST" };

export type CompanionOutboundMessage =
  | {
      type: "STATE_SYNC";
      slideIndex: number;
      totalSlides: number;
      activeLayout: LayoutId;
      slideTitle?: string;
      scriptText?: string;
      isRecording: boolean;
      elapsedMs: number;
      strokes: Stroke[];
      currentSlideUrl?: string;
    }
  | { type: "SLIDE_UPDATE"; slideIndex: number; totalSlides: number; slideTitle?: string; currentSlideUrl?: string }
  | { type: "LAYOUT_UPDATE"; activeLayout: LayoutId }
  | { type: "RECORDING_UPDATE"; isRecording: boolean; elapsedMs: number }
  | { type: "PROMPTER_UPDATE"; scriptText: string }
  | { type: "STROKES_UPDATE"; strokes: Stroke[] }
  | { type: "HEARTBEAT_PONG"; serverTime: number; clientTime: number }
  | { type: "CONNECT_ACK"; sessionId: string };
