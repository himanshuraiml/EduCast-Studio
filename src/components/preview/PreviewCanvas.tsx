import { useEffect, useRef, useState, useCallback } from "react";
import { useLayout } from "../../store/useLayout";
import { useDevices } from "../../store/useDevices";
import { useRecording } from "../../store/useRecording";
import { useDrawing } from "../../store/useDrawing";
import type { LayoutId, BrandingConfig } from "../../types";

const TARGET_FPS = 60;
const FRAME_INTERVAL = 1000 / TARGET_FPS;

/** object-fit: contain — centres source inside dest, letterboxes remainder */
function drawContain(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  dx: number, dy: number, dw: number, dh: number,
  srcW: number, srcH: number,
) {
  if (!srcW || !srcH) return;
  const scale = Math.min(dw / srcW, dh / srcH);
  const nw = srcW * scale;
  const nh = srcH * scale;
  ctx.drawImage(img, dx + (dw - nw) / 2, dy + (dh - nh) / 2, nw, nh);
}

/** object-fit: cover — crops source to fill dest with no distortion */
function drawCover(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  dx: number, dy: number, dw: number, dh: number,
  srcW: number, srcH: number,
) {
  if (!srcW || !srcH) return;
  const scale = Math.max(dw / srcW, dh / srcH);
  const sw = dw / scale;
  const sh = dh / scale;
  const sx = (srcW - sw) / 2;
  const sy = (srcH - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

export type CameraShape = "circle" | "square";

interface Props {
  width?: number;
  height?: number;
  cameraShape?: CameraShape;
  portraitBlur?: boolean;
  cameraFrame?: boolean;
  branding?: BrandingConfig;
  onCanvasStream?: (stream: MediaStream) => void;
  /** Replaces the raw camera stream (e.g. virtual background processed output) */
  cameraStreamOverride?: MediaStream | null;
}

export default function PreviewCanvas({
  width = 1280,
  height = 720,
  cameraShape = "square",
  portraitBlur = false,
  cameraFrame = true,
  branding,
  onCanvasStream,
  cameraStreamOverride,
}: Props) {
  const canvasRef      = useRef<HTMLCanvasElement>(null);
  const screenVideoRef = useRef<HTMLVideoElement>(null);
  const cameraVideoRef = useRef<HTMLVideoElement>(null);
  const animRef        = useRef<number>(0);
  const lastDrawRef    = useRef(0);
  const ctxRef         = useRef<CanvasRenderingContext2D | null>(null);
  const streamEmitted  = useRef(false);

  const { activeLayout } = useLayout();
  const { screenStream, cameraStream, cameraSources, activeCameraSourceId } = useDevices();
  const { state } = useRecording();

  // When a multi-cam source is active, use its stream; override wins when virtual bg is on
  const activeCamStream = cameraStreamOverride ??
    (activeCameraSourceId
      ? (cameraSources.find((s) => s.deviceId === activeCameraSourceId)?.stream ?? cameraStream)
      : cameraStream);

  const [fps, setFps]             = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [contextLost, setContextLost] = useState(false);

  const fpsCounterRef = useRef({ frames: 0, lastTime: performance.now() });
  const analyserRef   = useRef<AnalyserNode | null>(null);
  const audioCtxRef   = useRef<AudioContext | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const watermarkImgRef = useRef<HTMLImageElement | null>(null);
  const watermarkUrlRef = useRef<string | undefined>(undefined);

  // Layout regions (normalised 0–1)
  type Region = { x: number; y: number; w: number; h: number } | null;
  function getRegions(layout: LayoutId): { screen: Region; camera: Region } {
    switch (layout) {
      case 1: return { screen: { x: 0, y: 0, w: 1, h: 1 },        camera: { x: 0.72, y: 0.72, w: 0.26, h: 0.26 } };
      case 2: return { screen: { x: 0, y: 0, w: 0.5, h: 1 },      camera: { x: 0.5, y: 0, w: 0.5, h: 1 } };
      case 3: return { screen: { x: 0.72, y: 0.02, w: 0.26, h: 0.2 }, camera: { x: 0.15, y: 0, w: 0.7, h: 1 } };
      case 4: return { screen: { x: 0, y: 0, w: 1, h: 1 },        camera: { x: 0.38, y: 0.85, w: 0.24, h: 0.13 } };
      case 5: return { screen: null,                                camera: { x: 0, y: 0, w: 1, h: 1 } };
      // Whiteboard: blank canvas (filled above), camera PiP bottom-left
      case 6: return { screen: null,                                camera: { x: 0.02, y: 0.70, w: 0.24, h: 0.28 } };
      default: return { screen: { x: 0, y: 0, w: 1, h: 1 },       camera: null };
    }
  }

  const initAudioAnalyser = useCallback((stream: MediaStream) => {
    if (!stream || stream.getAudioTracks().length === 0) return;
    if (audioCtxRef.current) audioCtxRef.current.close();
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    ctx.createMediaStreamSource(stream).connect(analyser);
    audioCtxRef.current = ctx;
    analyserRef.current = analyser;
  }, []);

  useEffect(() => {
    if (screenStream && screenVideoRef.current) {
      screenVideoRef.current.srcObject = screenStream;
      screenVideoRef.current.play().catch(() => null);
    }
  }, [screenStream]);

  useEffect(() => {
    if (activeCamStream && cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = activeCamStream;
      cameraVideoRef.current.play().catch(() => null);
      if (screenStream) initAudioAnalyser(screenStream);
      else initAudioAnalyser(activeCamStream);
    }
  }, [activeCamStream, screenStream, initAudioAnalyser]);

  const draw = useCallback((now: number) => {
    const canvas = canvasRef.current;
    const ctx    = ctxRef.current;
    if (!canvas || !ctx) return;

    // Emit canvas capture stream once (after first frame)
    if (!streamEmitted.current && onCanvasStream) {
      try {
        const s = canvas.captureStream(TARGET_FPS);
        onCanvasStream(s);
        streamEmitted.current = true;
      } catch { /* captureStream not supported */ }
    }

    if (now - lastDrawRef.current < FRAME_INTERVAL) {
      animRef.current = requestAnimationFrame(draw);
      return;
    }
    lastDrawRef.current = now;

    const W = canvas.width;
    const H = canvas.height;
    const { screen, camera } = getRegions(activeLayout);

    // Layout 6 = whiteboard: light paper background; all others use dark studio black
    ctx.fillStyle = activeLayout === 6 ? "#f8f7f4" : "#0f0f0f";
    ctx.fillRect(0, 0, W, H);

    // ── Screen / slides (contain — show entire content) ──
    if (screen && screenVideoRef.current?.readyState === 4) {
      const { x, y, w, h } = screen;
      const sv = screenVideoRef.current;
      drawContain(ctx, sv, x * W, y * H, w * W, h * H, sv.videoWidth, sv.videoHeight);
    }

    // ── Camera (cover — fill region without distortion, circle or square) ──
    if (camera && cameraVideoRef.current?.readyState === 4) {
      const { x, y, w, h } = camera;
      const cv  = cameraVideoRef.current;
      const dx  = x * W, dy = y * H, dw = w * W, dh = h * H;
      const pip = w < 0.5; // small region gets border treatment

      ctx.save();

      if (portraitBlur) {
        // Draw standard backdrop clip path to container
        ctx.beginPath();
        if (cameraShape === "circle") {
          const cx = dx + dw / 2;
          const cy = dy + dh / 2;
          const r  = Math.min(dw, dh) / 2;
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
        } else {
          if (pip) ctx.roundRect(dx, dy, dw, dh, 10);
          else ctx.rect(dx, dy, dw, dh);
        }
        ctx.clip();

        // 1. Draw heavy ambient blurred background (WebKit-compatible bilinear downscale-upscale)
        if (!offscreenCanvasRef.current) {
          offscreenCanvasRef.current = document.createElement("canvas");
        }
        const osc = offscreenCanvasRef.current;
        osc.width = 40;
        osc.height = 30;
        const osCtx = osc.getContext("2d");
        if (osCtx) {
          osCtx.imageSmoothingEnabled = true;
          const scale = Math.max(osc.width / cv.videoWidth, osc.height / cv.videoHeight);
          const sw = osc.width / scale;
          const sh = osc.height / scale;
          const sx = (cv.videoWidth - sw) / 2;
          const sy = (cv.videoHeight - sh) / 2;
          osCtx.drawImage(cv, sx, sy, sw, sh, 0, 0, osc.width, osc.height);
        }

        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(osc, dx, dy, dw, dh);
        
        // Add elegant dark ambient overlay to hide details completely
        ctx.fillStyle = "rgba(10, 11, 15, 0.65)";
        ctx.fillRect(dx, dy, dw, dh);
        ctx.restore();

        // 2. Draw centered sharp feathered user face spotlight on top
        if (!offscreenMaskCanvasRef.current) {
          offscreenMaskCanvasRef.current = document.createElement("canvas");
        }
        const oscMask = offscreenMaskCanvasRef.current;
        oscMask.width = dw;
        oscMask.height = dh;
        const osMaskCtx = oscMask.getContext("2d");
        if (osMaskCtx) {
          osMaskCtx.clearRect(0, 0, dw, dh);
          
          // Draw sharp webcam feed covering the offscreen mask
          drawCover(osMaskCtx, cv, 0, 0, dw, dh, cv.videoWidth, cv.videoHeight);
          
          // Apply feathered face focus radial mask relative to the offscreen coordinates
          const ocx = dw / 2;
          const ocy = dh * 0.43; // perfectly centered on user face
          
          // Outer radius is slightly narrower to keep the background clutter 100% blurred
          const orInner = Math.min(dw, dh) * 0.16; // Face fully sharp
          const orOuter = Math.min(dw, dh) * 0.44; // Feathers and blends all sides into complete blur
          
          const ograd = osMaskCtx.createRadialGradient(ocx, ocy, orInner, ocx, ocy, orOuter);
          ograd.addColorStop(0, "rgba(0, 0, 0, 1)");
          ograd.addColorStop(0.25, "rgba(0, 0, 0, 0.95)");
          ograd.addColorStop(0.65, "rgba(0, 0, 0, 0.35)");
          ograd.addColorStop(1, "rgba(0, 0, 0, 0)");
          
          osMaskCtx.save();
          osMaskCtx.globalCompositeOperation = "destination-in";
          osMaskCtx.fillStyle = ograd;
          osMaskCtx.fillRect(0, 0, dw, dh);
          osMaskCtx.restore();
        }

        // Draw the masked face onto the main canvas over the blurred backdrop
        ctx.drawImage(oscMask, dx, dy, dw, dh);
        
        ctx.restore(); // restore the save from line 160

        // 3. Draw a gorgeous premium glowing border around the camera container
        if (cameraFrame) {
          ctx.save();
          ctx.beginPath();
          if (cameraShape === "circle") {
            const cx = dx + dw / 2;
            const cy = dy + dh / 2;
            const r  = Math.min(dw, dh) / 2;
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
          } else {
            if (pip) ctx.roundRect(dx, dy, dw, dh, 10);
            else ctx.rect(dx, dy, dw, dh);
          }
          ctx.strokeStyle = "rgba(192, 193, 255, 0.75)";
          ctx.lineWidth = pip ? 2 : 3;
          ctx.stroke();
          ctx.restore();
        }
      } else {
        if (cameraShape === "circle") {
          // Circle inscribed in the region
          const cx = dx + dw / 2;
          const cy = dy + dh / 2;
          const r  = Math.min(dw, dh) / 2;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.clip();
          drawCover(ctx, cv, cx - r, cy - r, r * 2, r * 2, cv.videoWidth, cv.videoHeight);
          ctx.restore();
          // Circle border
          if (cameraFrame) {
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.strokeStyle = "rgba(192,193,255,0.7)";
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }
        } else {
          // Square / rounded-rect
          ctx.beginPath();
          if (pip) ctx.roundRect(dx, dy, dw, dh, 10);
          else ctx.rect(dx, dy, dw, dh);
          ctx.clip();
          drawCover(ctx, cv, dx, dy, dw, dh, cv.videoWidth, cv.videoHeight);
          ctx.restore();
          if (pip && cameraFrame) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(dx, dy, dw, dh, 10);
            ctx.strokeStyle = "rgba(192,193,255,0.6)";
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }

    // ── Watermark overlay ──
    if (branding?.watermarkUrl) {
      // Reload image if URL changed
      if (watermarkUrlRef.current !== branding.watermarkUrl) {
        watermarkUrlRef.current = branding.watermarkUrl;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = branding.watermarkUrl;
        img.onload = () => { watermarkImgRef.current = img; };
      }
      const wImg = watermarkImgRef.current;
      if (wImg && wImg.complete && wImg.naturalWidth > 0) {
        // Limit to 10% canvas width, 7% canvas height — compact logo badge
        const maxW = W * 0.10;
        const maxH = H * 0.07;
        const scale = Math.min(maxW / wImg.naturalWidth, maxH / wImg.naturalHeight);
        const iw = wImg.naturalWidth * scale;
        const ih = wImg.naturalHeight * scale;
        const pad = 14;
        let ix = pad, iy = pad;
        const anchor = branding.watermarkAnchor ?? "bottom-right";
        if (anchor === "top-right" || anchor === "bottom-right") ix = W - iw - pad;
        if (anchor === "center") { ix = (W - iw) / 2; iy = (H - ih) / 2; }
        if (anchor === "bottom-left" || anchor === "bottom-right") iy = H - ih - pad;
        ctx.save();
        ctx.globalAlpha = branding.watermarkOpacity ?? 0.85;
        ctx.drawImage(wImg, ix, iy, iw, ih);
        ctx.restore();
      }
    } else {
      // Clear stale image when removed
      watermarkImgRef.current = null;
      watermarkUrlRef.current = undefined;
    }

    // ── Lower Third overlay ──
    // Slim nameplate: only spans left ~55% of frame so it doesn't collide with PiP camera in bottom-right
    if (branding?.lowerThirdVisible && branding.lowerThirdText?.trim()) {
      const text = branding.lowerThirdText.trim();
      const subtext = branding.lowerThirdSubtext?.trim() || "";
      const style = branding.lowerThirdStyle ?? "minimal";

      // If we have subtext, make the bar slightly taller (8% vs 6.5%)
      const barH = Math.round(H * (subtext ? 0.08 : 0.065));
      const barW = W * 0.52;   // only left 52% — stays clear of PiP cam
      const barY = H - barH;   // flush to bottom edge, no extra margin
      const textX = W * 0.025;

      ctx.save();

      if (style === "gradient") {
        // Indigo gradient fading right → fully transparent so bar edge is soft
        const grad = ctx.createLinearGradient(0, 0, barW, 0);
        grad.addColorStop(0,   "rgba(79, 70, 229, 0.95)");
        grad.addColorStop(0.7, "rgba(99, 102, 241, 0.85)");
        grad.addColorStop(1,   "rgba(99, 102, 241, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, barY, barW, barH);
      } else if (style === "bold") {
        // Solid dark bar with indigo left accent stripe
        ctx.fillStyle = "rgba(6, 8, 20, 0.90)";
        ctx.fillRect(0, barY, barW, barH);
        ctx.fillStyle = "#6366f1";
        ctx.fillRect(0, barY, 4, barH);
      } else {
        // Minimal: semi-transparent dark bar with subtle fade-right
        const minGrad = ctx.createLinearGradient(0, 0, barW, 0);
        minGrad.addColorStop(0,   "rgba(6, 14, 32, 0.82)");
        minGrad.addColorStop(0.8, "rgba(6, 14, 32, 0.78)");
        minGrad.addColorStop(1,   "rgba(6, 14, 32, 0)");
        ctx.fillStyle = minGrad;
        ctx.fillRect(0, barY, barW, barH);
      }

      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 3;
      const offsetLeft = style === "bold" ? 10 : 0;

      if (subtext) {
        // Two-line layout: Name and Department/Title
        const nameFontSize = Math.round(barH * 0.35);
        const deptFontSize = Math.round(barH * 0.25);

        // Name (Top Line)
        ctx.font = `700 ${nameFontSize}px 'Inter', 'Geist', system-ui, sans-serif`;
        ctx.textBaseline = "alphabetic";
        ctx.fillText(text, textX + offsetLeft, barY + barH * 0.45);

        // Department (Bottom Line)
        ctx.font = `500 ${deptFontSize}px 'Inter', 'Geist', system-ui, sans-serif`;
        ctx.fillStyle = style === "gradient" ? "#dae2fd" : "#c0c1ff";
        ctx.textBaseline = "top";
        ctx.fillText(subtext, textX + offsetLeft, barY + barH * 0.53);
      } else {
        // Single line layout
        const fontSize = Math.round(barH * 0.48);
        ctx.font = `600 ${fontSize}px 'Inter', 'Geist', system-ui, sans-serif`;
        ctx.textBaseline = "middle";
        ctx.fillText(text, textX + offsetLeft, barY + barH / 2);
      }

      ctx.shadowBlur = 0;
      ctx.restore();
    }

    // ── Annotation / drawing overlay (pen tablet, whiteboard) ──
    // Read imperatively so the draw callback doesn't depend on drawing state
    const drawingCanvas = useDrawing.getState().canvasEl;
    if (drawingCanvas) {
      ctx.save();
      ctx.drawImage(drawingCanvas, 0, 0, W, H);
      ctx.restore();
    }

    // ── FPS counter ──
    const fpsC = fpsCounterRef.current;
    fpsC.frames++;
    if (now - fpsC.lastTime >= 1000) {
      setFps(fpsC.frames);
      fpsC.frames = 0;
      fpsC.lastTime = now;
    }

    // ── Audio level ──
    if (analyserRef.current) {
      const data = new Uint8Array(analyserRef.current.frequencyBinCount);
      analyserRef.current.getByteFrequencyData(data);
      const avg = data.reduce((s, v) => s + v, 0) / data.length;
      setAudioLevel(avg / 255);
    }

    animRef.current = requestAnimationFrame(draw);
  }, [activeLayout, cameraShape, cameraFrame, portraitBlur, branding, onCanvasStream]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    ctxRef.current = canvas.getContext("2d");
    streamEmitted.current = false; // re-emit if draw restarts

    const onLost = () => {
      setContextLost(true);
      setTimeout(() => {
        setContextLost(false);
        ctxRef.current = canvas.getContext("2d");
        animRef.current = requestAnimationFrame(draw);
      }, 2000);
    };
    canvas.addEventListener("contextlost", onLost);
    animRef.current = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animRef.current);
      canvas.removeEventListener("contextlost", onLost);
    };
  }, [draw]);

  const fpsColor = fps < 15 ? "text-red-500" : fps < 30 ? "text-amber-400" : "text-green-400";

  return (
    <div className="relative w-full h-full bg-[#0f0f0f]">
      <video ref={screenVideoRef} className="hidden" muted playsInline />
      <video ref={cameraVideoRef} className="hidden" muted playsInline />

      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className="w-full h-full block"
      />

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 text-white text-sm">
          Reinitializing canvas…
        </div>
      )}

      {/* FPS + REC HUD */}
      <div className="absolute top-3 left-3 flex items-center gap-3 bg-black/50 backdrop-blur-sm px-2.5 py-1 rounded-md border border-white/5">
        <span className={`text-xs font-mono font-bold ${fpsColor}`}>{fps} FPS</span>
        {state === "recording" && (
          <div className="flex items-center gap-1.5">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
            </span>
            <span className="text-[10px] font-mono font-bold text-red-400 tracking-wider">REC</span>
          </div>
        )}
        {state === "paused" && (
          <span className="text-[10px] font-mono font-bold text-amber-400 tracking-wider">PAUSED</span>
        )}
      </div>

      {/* VU meter */}
      <div className="absolute top-3 right-3 flex items-end gap-0.5 h-8">
        {Array.from({ length: 16 }).map((_, i) => {
          const threshold = (i + 1) / 16;
          const active    = audioLevel >= threshold;
          const barColor  = threshold > 0.85
            ? active ? "bg-red-500"    : "bg-red-900/30"
            : threshold > 0.6
            ? active ? "bg-amber-400"  : "bg-amber-900/30"
            : active ? "bg-green-400"  : "bg-green-900/30";
          return (
            <div
              key={i}
              className={`w-1.5 rounded-sm transition-colors duration-75 ${barColor}`}
              style={{ height: `${50 + i * 3}%` }}
            />
          );
        })}
      </div>

      {/* No source placeholder */}
      {!screenStream && !activeCamStream && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-[#908fa0] select-none pointer-events-none gap-2">
          <span className="material-symbols-outlined text-[48px] opacity-30">videocam_off</span>
          <p className="text-sm font-mono opacity-50">Select a screen or camera source to begin</p>
        </div>
      )}
    </div>
  );
}
