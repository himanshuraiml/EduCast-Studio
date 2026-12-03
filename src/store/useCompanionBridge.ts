import { create } from "zustand";
import { CompanionTransport } from "../services/companionSocket";
import type { CompanionInboundMessage } from "../types/companion";
import type { StrokePoint } from "../types";
import { useDrawing } from "./useDrawing";
import { useLayout } from "./useLayout";
import { useSlidesStore } from "./useSlidesStore";
import { useRecording } from "./useRecording";
import { useCaptions } from "./useCaptions";
import { useStudioSetup } from "./useStudioSetup";
import { captureSlideFrame, setNativeLaser } from "../services/nativeDevices";

/** 128-bit CSPRNG pairing secret. It names the relay room, so only a device given the QR/link can join. */
export function generatePairingSecret(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

interface CompanionBridgeState {
  sessionId: string;
  isConnected: boolean;
  connectedDeviceName: string | null;
  latencyMs: number;
  modalOpen: boolean;
  laserPoint: StrokePoint | null;
  transport: CompanionTransport | null;
  setModalOpen: (open: boolean) => void;
  setSessionId: (id: string) => void;
  initDesktopBridge: (onNextSlide: () => void, onPrevSlide: () => void) => () => void;
  broadcastStateSync: (slideUrl?: string) => void;
}

export const useCompanionBridge = create<CompanionBridgeState>((set, get) => ({
  sessionId: generatePairingSecret(),
  isConnected: false,
  connectedDeviceName: null,
  latencyMs: 12,
  modalOpen: false,
  laserPoint: null,
  transport: null,

  setModalOpen: (modalOpen) => set({ modalOpen }),
  setSessionId: (sessionId) => set({ sessionId }),

  broadcastStateSync: (slideUrl?: string) => {
    const { transport } = get();
    if (!transport) return;

    const slides = useSlidesStore.getState();
    const layout = useLayout.getState();
    const recording = useRecording.getState();

    transport.sendToTablet({
      type: "STATE_SYNC",
      isRecording: recording.state === "recording",
      elapsedMs: recording.elapsedMs,
      activeLayout: layout.activeLayout,
      currentSlideUrl: slideUrl || `/api/live-slide.jpg?t=${Date.now()}`,
      slideIndex: slides.activeSlideIndex,
      totalSlides: Math.max(slides.activeSlideIndex, slides.slideMarkers.length, 1),
      slideTitle: slides.slideMarkers[slides.activeSlideIndex - 1]?.title || `Slide ${slides.activeSlideIndex}`,
      strokes: useDrawing.getState().strokes,
    });
  },

  initDesktopBridge: (onNextSlide, onPrevSlide) => {
    const { sessionId } = get();
    const transport = new CompanionTransport(sessionId);
    set({ transport });

    transport.setOnInbound((msg: CompanionInboundMessage) => {
      // Ignore every control message until a device has completed the pairing handshake.
      if (msg.type !== "CONNECT_REQUEST" && !get().isConnected) return;

      switch (msg.type) {
        case "CONNECT_REQUEST": {
          set({ isConnected: true, connectedDeviceName: msg.deviceName });
          transport.sendToTablet({ type: "CONNECT_ACK", sessionId });
          transport.sendToTablet({ type: "PROMPTER_UPDATE", scriptText: useCaptions.getState().scriptText });
          // Auto-capture live screen / presentation frame for the tablet
          const targetId = useStudioSetup.getState().selectedTargetId;
          captureSlideFrame(targetId).then(() => {
            get().broadcastStateSync(`/api/live-slide.jpg?t=${Date.now()}`);
          }).catch(() => {
            get().broadcastStateSync();
          });
          break;
        }

        case "HEARTBEAT_PING": {
          transport.sendToTablet({
            type: "HEARTBEAT_PONG",
            clientTime: msg.clientTime,
            serverTime: Date.now(),
          });
          break;
        }

        case "STROKE_START": {
          const drawStore = useDrawing.getState();
          if (!drawStore.enabled) {
            drawStore.setEnabled(true);
          }
          if (msg.tool === "eraser") {
            drawStore.setTool("eraser");
          } else {
            drawStore.setTool("pen");
            drawStore.setColor(msg.color);
            drawStore.setStrokeWidth(msg.width);
          }
          drawStore.startStroke(msg.point);
          break;
        }

        case "STROKE_POINTS": {
          useDrawing.getState().appendPoints(msg.points);
          break;
        }

        case "STROKE_END": {
          useDrawing.getState().endStroke();
          break;
        }

        case "STROKE_UNDO": {
          useDrawing.getState().undoStroke();
          break;
        }

        case "STROKE_CLEAR": {
          useDrawing.getState().clearStrokes();
          break;
        }

        case "SLIDE_NAV": {
          if (msg.dir === "next") {
            onNextSlide();
          } else {
            onPrevSlide();
          }
          // After slide navigation, wait 200ms for slide transition animation then capture frame
          setTimeout(() => {
            const targetId = useStudioSetup.getState().selectedTargetId;
            captureSlideFrame(targetId).then(() => {
              const slides = useSlidesStore.getState();
              transport.sendToTablet({
                type: "SLIDE_UPDATE",
                slideIndex: slides.activeSlideIndex,
                totalSlides: Math.max(slides.activeSlideIndex, slides.slideMarkers.length, 1),
                slideTitle: slides.slideMarkers[slides.activeSlideIndex - 1]?.title || `Slide ${slides.activeSlideIndex}`,
                currentSlideUrl: `/api/live-slide.jpg?t=${Date.now()}`,
              });
            }).catch(() => {});
          }, 200);
          break;
        }

        case "REFRESH_SCREEN_REQUEST": {
          const targetId = useStudioSetup.getState().selectedTargetId;
          captureSlideFrame(targetId).then(() => {
            const slides = useSlidesStore.getState();
            transport.sendToTablet({
              type: "SLIDE_UPDATE",
              slideIndex: slides.activeSlideIndex,
              totalSlides: Math.max(slides.activeSlideIndex, slides.slideMarkers.length, 1),
              slideTitle: slides.slideMarkers[slides.activeSlideIndex - 1]?.title || `Slide ${slides.activeSlideIndex}`,
              currentSlideUrl: `/api/live-slide.jpg?t=${Date.now()}`,
            });
          }).catch(() => {});
          break;
        }

        case "LAYOUT_SELECT": {
          useLayout.getState().setLayout(msg.layoutId);
          break;
        }

        case "LASER_MOVE": {
          set({ laserPoint: msg.point });
          if (msg.point) {
            setNativeLaser(true, msg.point.x, msg.point.y).catch(() => {});
          } else {
            setNativeLaser(false, 0, 0).catch(() => {});
          }
          break;
        }
      }
    });

    // Keep the tablet's prompter in step with the script as it is edited.
    const unsubScript = useCaptions.subscribe((s, prev) => {
      if (s.scriptText !== prev.scriptText) {
        transport.sendToTablet({ type: "PROMPTER_UPDATE", scriptText: s.scriptText });
      }
    });

    return () => {
      unsubScript();
      setNativeLaser(false, 0, 0).catch(() => {});
      transport.destroy();
      set({ transport: null, isConnected: false, connectedDeviceName: null });
    };
  },
}));
