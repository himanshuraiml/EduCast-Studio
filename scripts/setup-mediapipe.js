#!/usr/bin/env node
// Copies MediaPipe selfie-segmentation binary assets from node_modules to public/
// so the WASM files are served locally (no CDN fetch needed in Tauri webview).
import { cpSync, mkdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const src = resolve(__dirname, "../node_modules/@mediapipe/selfie_segmentation");
const dst = resolve(__dirname, "../public/mediapipe/selfie_segmentation");

mkdirSync(dst, { recursive: true });
cpSync(src, dst, { recursive: true });
console.log("✓ MediaPipe assets copied to public/mediapipe/");
