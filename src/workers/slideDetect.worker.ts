interface SlideDetectConfig {
  threshold: number; // 0–1, SSIM difference required to trigger (default 0.15)
  sampleRate: number; // fps to sample at (default 2)
}

interface SlideDetectMessage {
  type: "init" | "frame" | "setConfig" | "stop";
  bitmap?: ImageBitmap;
  config?: SlideDetectConfig;
}

let config: SlideDetectConfig = { threshold: 0.15, sampleRate: 2 };
let prevImageData: Uint8ClampedArray | null = null;
let offscreen: OffscreenCanvas | null = null;
let offCtx: OffscreenCanvasRenderingContext2D | null = null;
let lastSampleTime = 0;

function computePixelDiff(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let diff = 0;
  const step = 4 * 8; // sample every 8th pixel for performance
  for (let i = 0; i < a.length; i += step) {
    diff += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  }
  const maxDiff = (a.length / step) * 3 * 255;
  return diff / maxDiff;
}

self.onmessage = (e: MessageEvent<SlideDetectMessage>) => {
  const msg = e.data;

  switch (msg.type) {
    case "init":
      offscreen = new OffscreenCanvas(320, 180);
      offCtx = offscreen.getContext("2d") as OffscreenCanvasRenderingContext2D;
      break;

    case "setConfig":
      if (msg.config) config = msg.config;
      break;

    case "frame": {
      if (!msg.bitmap || !offCtx || !offscreen) break;

      const now = performance.now();
      const interval = 1000 / config.sampleRate;
      if (now - lastSampleTime < interval) break;
      lastSampleTime = now;

      offCtx.drawImage(msg.bitmap, 0, 0, offscreen.width, offscreen.height);
      const imageData = offCtx.getImageData(0, 0, offscreen.width, offscreen.height).data;

      if (prevImageData) {
        const diff = computePixelDiff(prevImageData, imageData);
        if (diff > config.threshold) {
          self.postMessage({ type: "slideChange", diff, timestamp: now });
        }
      }

      prevImageData = new Uint8ClampedArray(imageData);
      break;
    }

    case "stop":
      prevImageData = null;
      break;
  }
};

export {};
