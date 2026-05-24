import { useEffect, useRef, useState } from "react";
import type { VBType, BlurAmount } from "../store/useVirtualBgStore";
import { PRESET_BG } from "../store/useVirtualBgStore";

export interface VBConfig {
  type: VBType;
  blurAmount: BlurAmount;
  bgColor: string;
  presetId: string;
  customImageSrc: string | null;
}

// Serve WASM/model assets from public/mediapipe/ — avoids CDN fetch in Tauri webview
const MEDIAPIPE_BASE = "/mediapipe/selfie_segmentation";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SegInstance = any;

function drawBackground(
  ctx: CanvasRenderingContext2D,
  cfg: VBConfig,
  src: CanvasImageSource,
  customImg: HTMLImageElement | null,
  w: number,
  h: number,
) {
  if (cfg.type === "blur") {
    const b = cfg.blurAmount;
    ctx.save();
    ctx.filter = `blur(${b}px)`;
    // extend past edges so blur doesn't fade to black at borders
    ctx.drawImage(src, -b * 2, -b * 2, w + b * 4, h + b * 4);
    ctx.filter = "none";
    ctx.restore();
  } else if (cfg.type === "color") {
    ctx.fillStyle = cfg.bgColor;
    ctx.fillRect(0, 0, w, h);
  } else if (cfg.type === "preset") {
    const preset = PRESET_BG.find((p) => p.id === cfg.presetId) ?? PRESET_BG[0];
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, preset.colors[0]);
    grad.addColorStop(1, preset.colors[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (cfg.type === "custom" && customImg) {
    // cover-fit the background image
    const scale = Math.max(w / customImg.naturalWidth, h / customImg.naturalHeight);
    const sw = customImg.naturalWidth * scale;
    const sh = customImg.naturalHeight * scale;
    ctx.drawImage(customImg, (w - sw) / 2, (h - sh) / 2, sw, sh);
  } else {
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(0, 0, w, h);
  }
}

/**
 * Processes a camera stream through MediaPipe Selfie Segmentation and
 * composites the person over the chosen virtual background.
 * Returns rawStream directly when type === "none" (zero overhead).
 */
export function useVirtualBackground(
  rawStream: MediaStream | null,
  config: VBConfig,
): MediaStream | null {
  const [outStream, setOutStream] = useState<MediaStream | null>(null);

  // Always-current config — updated every render, read inside rAF closures
  const cfgRef = useRef(config);
  cfgRef.current = config;

  // Off-screen DOM elements created once, reused across stream/type changes
  const videoRef  = useRef<HTMLVideoElement | null>(null);
  const outRef    = useRef<HTMLCanvasElement | null>(null); // composited output
  const personRef = useRef<HTMLCanvasElement | null>(null); // person isolation work canvas
  const segRef    = useRef<SegInstance>(null);
  const rafRef    = useRef<number>(0);
  const activeRef = useRef(false);

  // Custom image cache
  const customImgRef = useRef<HTMLImageElement | null>(null);
  const customSrcRef = useRef<string | null>(null);

  // True once captureStream has been called for the current activation;
  // reset to false on every cleanup so a new stream is captured on restart
  const streamReadyRef = useRef(false);

  // ── Create off-screen elements once ─────────────────────────────
  useEffect(() => {
    const vid        = document.createElement("video");
    vid.muted        = true;
    vid.playsInline  = true;
    videoRef.current  = vid;
    outRef.current    = document.createElement("canvas");
    personRef.current = document.createElement("canvas");
    return () => {
      videoRef.current  = null;
      outRef.current    = null;
      personRef.current = null;
    };
  }, []);

  // ── Cache custom image ────────────────────────────────────────────
  useEffect(() => {
    const src = config.customImageSrc;
    if (!src || src === customSrcRef.current) return;
    customSrcRef.current = src;
    const img = new Image();
    img.src = src;
    img.onload = () => { customImgRef.current = img; };
  }, [config.customImageSrc]);

  // ── Main effect: start / stop / restart on stream or type change ──
  useEffect(() => {
    if (config.type === "none" || !rawStream) {
      activeRef.current = false;
      cancelAnimationFrame(rafRef.current);
      setOutStream(null);
      return;
    }

    let destroyed = false;
    activeRef.current = true;

    async function start() {
      const video  = videoRef.current;
      const out    = outRef.current;
      const person = personRef.current;
      if (!video || !out || !person) return;

      // ── Lazy-init MediaPipe (once per hook lifetime) ─────────────
      if (!segRef.current) {
        const { SelfieSegmentation } = await import("@mediapipe/selfie_segmentation");
        if (destroyed) return;

        const seg: SegInstance = new SelfieSegmentation({
          locateFile: (f: string) => `${MEDIAPIPE_BASE}/${f}`,
        });
        seg.setOptions({ modelSelection: 1, selfieMode: false });

        seg.onResults((results: {
          segmentationMask: CanvasImageSource;
          image: CanvasImageSource;
        }) => {
          if (!activeRef.current) return;
          const o = outRef.current;
          const p = personRef.current;
          if (!o || !p || !results.segmentationMask) return;

          const w = o.width;
          const h = o.height;
          if (!w || !h) return;

          const outCtx    = o.getContext("2d")!;
          const personCtx = p.getContext("2d")!;
          const cfg       = cfgRef.current;

          // ── 1. Draw background ────────────────────────────────────
          outCtx.clearRect(0, 0, w, h);
          drawBackground(outCtx, cfg, results.image, customImgRef.current, w, h);

          // ── 2. Isolate person using segmentation mask ─────────────
          // destination-in: draw camera frame, then keep only where
          // the mask is opaque (person pixels have high alpha/luminance).
          personCtx.clearRect(0, 0, w, h);
          personCtx.drawImage(results.image, 0, 0, w, h);
          personCtx.globalCompositeOperation = "destination-in";
          personCtx.drawImage(results.segmentationMask, 0, 0, w, h);
          personCtx.globalCompositeOperation = "source-over"; // reset

          // ── 3. Composite person over background ───────────────────
          outCtx.drawImage(p, 0, 0, w, h);

          // ── 4. Expose the processed stream after FIRST real frame ─
          // captureStream is called here (not in start()) so the stream
          // always carries a valid composited frame from the very first
          // moment — no blank/black frames ever reach PreviewCanvas.
          if (!streamReadyRef.current) {
            streamReadyRef.current = true;
            const s = o.captureStream(30);
            if (activeRef.current) setOutStream(s);
          }
        });

        segRef.current = seg;
      }

      // ── Attach raw stream to off-screen video ────────────────────
      video.srcObject = rawStream;
      try { await video.play(); } catch { /* stream may have ended */ }
      if (destroyed) return;

      // ── Wait until first frame is available ──────────────────────
      if (video.readyState < 2) {
        await new Promise<void>((resolve) => {
          video.addEventListener("loadeddata", () => resolve(), { once: true });
        });
      }
      if (destroyed) return;

      // ── Size both work-canvases to video dimensions ───────────────
      const vw = video.videoWidth  || 1280;
      const vh = video.videoHeight || 720;
      out.width    = vw; out.height    = vh;
      person.width = vw; person.height = vh;

      // ── Per-frame MediaPipe processing loop ───────────────────────
      async function loop() {
        if (!activeRef.current || destroyed) return;
        const v = videoRef.current;
        if (v && v.readyState >= 2 && segRef.current) {
          try { await segRef.current.send({ image: v }); }
          catch (e) { console.warn("[VirtualBg] send error:", e); }
        }
        rafRef.current = requestAnimationFrame(loop);
      }
      rafRef.current = requestAnimationFrame(loop);
    }

    start().catch(console.error);

    return () => {
      destroyed = true;
      activeRef.current = false;
      streamReadyRef.current = false; // allow captureStream on next activation
      cancelAnimationFrame(rafRef.current);
      if (videoRef.current) videoRef.current.srcObject = null;
      setOutStream(null);
    };
  // Re-run only when the stream itself or the on/off toggle changes.
  // Config changes (blur level, preset, color) are handled via cfgRef
  // so the processing loop picks them up next frame without restarting.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawStream, config.type]);

  return config.type === "none" ? rawStream : outStream;
}
