/**
 * Renders broadcast-grade lower-third banners and formula pills onto an
 * offscreen canvas, exports them as high-resolution PNGs, and saves them to
 * the application cache directory for libobs's `image_source` to composite.
 */

async function saveBlobToDisk(blob: Blob, filename: string): Promise<string> {
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    try {
      const [{ writeFile }] = await Promise.all([
        import("@tauri-apps/plugin-fs"),
      ]);
      const { getOrCreateCacheDir } = await import("./cacheDir");
      const dir = await getOrCreateCacheDir();
      const path = `${dir}/${filename}`;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      await writeFile(path, bytes);
      return path;
    } catch (e) {
      console.warn("[bannerRenderer] Failed to write banner to disk cache:", e);
    }
  }

  // Convert blob to Data URL so both libobs and browser can load it
  if (typeof FileReader !== "undefined") {
    return new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => {
        if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
          resolve(URL.createObjectURL(blob));
        } else {
          resolve("data:image/png;base64,mock");
        }
      };
      reader.readAsDataURL(blob);
    });
  }

  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    return URL.createObjectURL(blob);
  }
  return "data:image/png;base64,mock";
}

async function exportCanvas(canvas: HTMLCanvasElement, filename: string): Promise<string> {
  try {
    const dataUrl = canvas.toDataURL("image/png");
    if (dataUrl && dataUrl.startsWith("data:image")) {
      if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
        try {
          const [{ writeFile }] = await Promise.all([
            import("@tauri-apps/plugin-fs"),
          ]);
          const { getOrCreateCacheDir } = await import("./cacheDir");
          const dir = await getOrCreateCacheDir();
          const path = `${dir}/${filename}`;
          const base64 = dataUrl.split(",")[1];
          const binary = atob(base64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          await writeFile(path, bytes);
          return path;
        } catch (_) {}
      }
      return dataUrl;
    }
  } catch (_) {}

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Banner canvas blob failed"))), "image/png");
  });
  return saveBlobToDisk(blob, filename);
}

/**
 * Renders a Topic Lower-Third broadcast banner.
 * HiDPI canvas resolution: 1400x280 (displays at 700x140 in 1080p).
 */
export async function renderLowerThirdBanner(
  tag: string,
  title: string,
  sub: string
): Promise<string> {
  const width = 1400;
  const height = 280;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not get 2d context for banner");

  const radius = 24;
  const paddingX = 44;

  // Background rounded rect with sharp left edge (border accent) and rounded right edge
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width - radius, 0);
  ctx.quadraticCurveTo(width, 0, width, radius);
  ctx.lineTo(width, height - radius);
  ctx.quadraticCurveTo(width, height, width - radius, height);
  ctx.lineTo(0, height);
  ctx.closePath();

  // Dark slate broadcast glass gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "rgba(12, 16, 26, 0.97)");
  grad.addColorStop(1, "rgba(24, 32, 48, 0.95)");
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle outer border (top, right, bottom)
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Left cyan accent bar
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(0, 0, 10, height);
  ctx.restore();

  // Typography
  ctx.save();
  // 1. Tag (e.g. "TOPIC 1" or "SECTION 2")
  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 22px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText((tag || "TOPIC").toUpperCase(), paddingX, 62);

  // 2. Main Title
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 38px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  // Truncate if title is very long
  let displayTitle = title || "Introduction";
  while (ctx.measureText(displayTitle).width > width - paddingX - 40 && displayTitle.length > 5) {
    displayTitle = displayTitle.slice(0, -4) + "…";
  }
  ctx.fillText(displayTitle, paddingX, 134);

  // 3. Subtitle / description
  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 24px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  let displaySub = sub || "";
  while (ctx.measureText(displaySub).width > width - paddingX - 40 && displaySub.length > 5) {
    displaySub = displaySub.slice(0, -4) + "…";
  }
  ctx.fillText(displaySub, paddingX, 206);
  ctx.restore();

  return exportCanvas(canvas, "educast_banner_overlay.png");
}

/**
 * Renders a Formula / Callout Pill banner.
 * HiDPI canvas resolution: 1000x170 (displays at 500x85 in 1080p).
 */
export async function renderFormulaBanner(
  desc: string,
  formula: string
): Promise<string> {
  const width = 1000;
  const height = 170;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not get 2d context for formula banner");

  const radius = height / 2;

  // Background pill
  ctx.save();
  ctx.beginPath();
  ctx.arc(radius, radius, radius - 4, Math.PI / 2, (3 * Math.PI) / 2);
  ctx.arc(width - radius, radius, radius - 4, (3 * Math.PI) / 2, Math.PI / 2);
  ctx.closePath();

  // Amber glass background
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "rgba(15, 23, 42, 0.96)");
  grad.addColorStop(1, "rgba(28, 38, 58, 0.94)");
  ctx.fillStyle = grad;
  ctx.fill();

  // Amber glowing pill border
  ctx.strokeStyle = "rgba(245, 158, 11, 0.65)";
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.restore();

  // Icon: Lightbulb
  ctx.save();
  ctx.font = "46px -apple-system, sans-serif";
  ctx.fillText("💡", 34, 108);

  // Label / Desc
  ctx.fillStyle = "#fbbf24";
  ctx.font = "bold 24px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  ctx.fillText((desc || "KEY FORMULA").toUpperCase(), 108, 68);

  // Formula text
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 32px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
  let displayFormula = formula || "";
  while (ctx.measureText(displayFormula).width > width - 130 && displayFormula.length > 5) {
    displayFormula = displayFormula.slice(0, -4) + "…";
  }
  ctx.fillText(displayFormula, 108, 126);
  ctx.restore();

  return exportCanvas(canvas, "educast_formula_overlay.png");
}
