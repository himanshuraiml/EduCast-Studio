import type { LayoutId } from "../types";

interface CompositorMessage {
  type: "init" | "frame" | "setLayout" | "setStreams" | "stop";
  canvasId?: string;
  layoutId?: LayoutId;
  screenFrame?: ImageBitmap;
  cameraFrame?: ImageBitmap;
}

interface LayoutConfig {
  screen: { x: number; y: number; w: number; h: number } | null;
  camera: { x: number; y: number; w: number; h: number } | null;
}

const W = 1920;
const H = 1080;

function getLayoutConfig(layoutId: LayoutId): LayoutConfig {
  switch (layoutId) {
    case 1: // PiP — screen full, camera bottom-right
      return {
        screen: { x: 0, y: 0, w: W, h: H },
        camera: { x: W * 0.72, y: H * 0.72, w: W * 0.26, h: H * 0.26 },
      };
    case 2: // Side-by-side 50/50
      return {
        screen: { x: 0, y: 0, w: W / 2, h: H },
        camera: { x: W / 2, y: 0, w: W / 2, h: H },
      };
    case 3: // Spotlight — camera 70% center, slides thumbnail
      return {
        screen: { x: W * 0.72, y: H * 0.02, w: W * 0.26, h: H * 0.2 },
        camera: { x: W * 0.15, y: 0, w: W * 0.7, h: H },
      };
    case 4: // Slides focus — fullscreen slides, camera thumbnail bottom
      return {
        screen: { x: 0, y: 0, w: W, h: H },
        camera: { x: W * 0.38, y: H * 0.85, w: W * 0.24, h: H * 0.13 },
      };
    case 5: // Webcam only
      return { screen: null, camera: { x: 0, y: 0, w: W, h: H } };
    default:
      return { screen: { x: 0, y: 0, w: W, h: H }, camera: null };
  }
}

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let layoutId: LayoutId = 1;
let rafHandle = 0;
let screenFrame: ImageBitmap | null = null;
let cameraFrame: ImageBitmap | null = null;
let lastFrameTime = 0;
let frameCount = 0;
let fps = 0;

function render(now: number) {
  if (!ctx || !canvas) return;
  const delta = now - lastFrameTime;
  if (delta > 0) {
    frameCount++;
    if (frameCount % 30 === 0) {
      fps = Math.round((30 / delta) * 1000);
      self.postMessage({ type: "fps", fps });
    }
  }
  lastFrameTime = now;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#0f0f11";
  ctx.fillRect(0, 0, W, H);

  const layout = getLayoutConfig(layoutId);

  if (layout.screen && screenFrame) {
    const { x, y, w, h } = layout.screen;
    ctx.drawImage(screenFrame, x, y, w, h);
  }
  if (layout.camera && cameraFrame) {
    const { x, y, w, h } = layout.camera;
    ctx.save();
    if (layout.camera.w < W * 0.5) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 12);
      ctx.clip();
    }
    ctx.drawImage(cameraFrame, x, y, w, h);
    ctx.restore();
  }

  rafHandle = requestAnimationFrame(render);
}

self.onmessage = (e: MessageEvent<CompositorMessage>) => {
  const msg = e.data;
  switch (msg.type) {
    case "init":
      canvas = (msg as unknown as { canvas: OffscreenCanvas }).canvas ?? null;
      if (canvas) {
        ctx = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
        rafHandle = requestAnimationFrame(render);
      }
      break;
    case "setLayout":
      if (msg.layoutId) layoutId = msg.layoutId;
      break;
    case "frame":
      if (msg.screenFrame) screenFrame = msg.screenFrame;
      if (msg.cameraFrame) cameraFrame = msg.cameraFrame;
      break;
    case "stop":
      cancelAnimationFrame(rafHandle);
      break;
  }
};

export {};
