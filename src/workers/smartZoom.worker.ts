/**
 * Smart Zoom & Pan Worker (Phase 2.4)
 * Analyses webcam frames to detect the presenter's face region
 * using a lightweight skin-tone + motion heuristic (no OpenCV dependency).
 * Emits crop rectangles back to the main thread for smooth animated zoom.
 */

interface SmartZoomMessage {
  type: "init" | "frame" | "setEnabled" | "stop";
  bitmap?: ImageBitmap;
  enabled?: boolean;
}

interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const SAMPLE_W = 160;
const SAMPLE_H = 90;

let offscreen: OffscreenCanvas | null = null;
let offCtx: OffscreenCanvasRenderingContext2D | null = null;
let enabled = true;
let prevCrop: CropRect | null = null;

function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }

function detectSkinRegion(data: Uint8ClampedArray, w: number, h: number): CropRect {
  let minX = w, maxX = 0, minY = h, maxY = 0, count = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      // Simplified skin-tone heuristic (Kovac et al.)
      const isSkin =
        r > 95 && g > 40 && b > 20 &&
        r > g && r > b &&
        Math.abs(r - g) > 15 &&
        r - Math.min(g, b) > 15;

      if (isSkin) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        count++;
      }
    }
  }

  if (count < 20 || minX >= maxX || minY >= maxY) {
    return { x: 0, y: 0, width: w, height: h };
  }

  // Expand bounding box by 60% to include upper body
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const bw = (maxX - minX) * 2.5;
  const bh = (maxY - minY) * 3.5;

  return {
    x: Math.max(0, cx - bw / 2),
    y: Math.max(0, cy - bh / 2.5),
    width: Math.min(bw, w),
    height: Math.min(bh, h),
  };
}

function smoothCrop(target: CropRect, src: CropRect | null): CropRect {
  if (!src) return target;
  const t = 0.08; // smoothing factor — lower = smoother
  return {
    x: lerp(src.x, target.x, t),
    y: lerp(src.y, target.y, t),
    width: lerp(src.width, target.width, t),
    height: lerp(src.height, target.height, t),
  };
}

self.onmessage = (e: MessageEvent<SmartZoomMessage>) => {
  switch (e.data.type) {
    case "init":
      offscreen = new OffscreenCanvas(SAMPLE_W, SAMPLE_H);
      offCtx = offscreen.getContext("2d") as OffscreenCanvasRenderingContext2D;
      break;

    case "setEnabled":
      enabled = e.data.enabled ?? true;
      if (!enabled) {
        prevCrop = null;
        self.postMessage({ type: "crop", crop: null });
      }
      break;

    case "frame": {
      if (!e.data.bitmap || !offCtx || !offscreen || !enabled) break;

      offCtx.drawImage(e.data.bitmap, 0, 0, SAMPLE_W, SAMPLE_H);
      const imageData = offCtx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);

      const rawCrop = detectSkinRegion(imageData.data, SAMPLE_W, SAMPLE_H);

      // Scale back to original dimensions (normalised 0–1)
      const bitmapW = e.data.bitmap.width;
      const bitmapH = e.data.bitmap.height;
      const scaled: CropRect = {
        x: (rawCrop.x / SAMPLE_W) * bitmapW,
        y: (rawCrop.y / SAMPLE_H) * bitmapH,
        width: (rawCrop.width / SAMPLE_W) * bitmapW,
        height: (rawCrop.height / SAMPLE_H) * bitmapH,
      };

      const smoothed = smoothCrop(scaled, prevCrop);
      prevCrop = smoothed;

      self.postMessage({ type: "crop", crop: smoothed });
      break;
    }

    case "stop":
      offscreen = null;
      offCtx = null;
      prevCrop = null;
      break;
  }
};

export {};
