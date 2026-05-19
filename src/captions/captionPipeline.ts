import { ipcInvoke, ipcListen } from "../services/ipc";
import { useCaptions } from "../store/useCaptions";
import type { CaptionLine } from "../types";
import type { UnlistenFn } from "@tauri-apps/api/event";

interface ISpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type SpeechRecognitionCtor = new () => ISpeechRecognition;
declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

let unlistenCaption: UnlistenFn | null = null;
let webSpeechRecognition: ISpeechRecognition | null = null;
const PAUSE_THRESHOLD_MS = 800;
let lastSpeechTime = 0;

export async function startCaptionPipeline(modelId: string, audioDeviceId?: string): Promise<void> {
  const { addLine, updateLine, setCaptionBackend } = useCaptions.getState();

  try {
    await ipcInvoke("start_caption_sidecar", { modelId, audioDevice: audioDeviceId });
    setCaptionBackend("whisper");

    unlistenCaption = await ipcListen<{ id: string; text: string; is_final: boolean; start_ms: number }>(
      "caption://line",
      (payload) => {
        const line: CaptionLine = {
          id: payload.id,
          text: payload.text,
          startMs: payload.start_ms,
          isFinal: payload.is_final,
        };
        if (payload.is_final) {
          addLine(line);
        } else {
          updateLine(payload.id, { text: payload.text });
        }
      }
    );
  } catch {
    setCaptionBackend("webspeech");
    startWebSpeechFallback(addLine, updateLine);
  }
}

function startWebSpeechFallback(
  addLine: (line: CaptionLine) => void,
  updateLine: (id: string, updates: Partial<CaptionLine>) => void
): void {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    console.warn("Web Speech API not available");
    return;
  }

  webSpeechRecognition = new SpeechRecognition();
  webSpeechRecognition.continuous = true;
  webSpeechRecognition.interimResults = true;
  webSpeechRecognition.lang = "en-US";

  let currentId = crypto.randomUUID();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  webSpeechRecognition.onresult = (event: any) => {
    const now = Date.now();
    const sinceLastSpeech = now - lastSpeechTime;
    lastSpeechTime = now;

    if (sinceLastSpeech > PAUSE_THRESHOLD_MS) {
      currentId = crypto.randomUUID();
    }

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const text = result[0].transcript;
      if (result.isFinal) {
        addLine({ id: currentId, text, startMs: now, isFinal: true });
        currentId = crypto.randomUUID();
      } else {
        const existing = useCaptions.getState().lines.find((l) => l.id === currentId);
        if (existing) {
          updateLine(currentId, { text });
        } else {
          addLine({ id: currentId, text, startMs: now, isFinal: false });
        }
      }
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  webSpeechRecognition.onerror = (e: any) => console.warn("Speech recognition error:", e.error);
  webSpeechRecognition.onend = () => webSpeechRecognition?.start();
  webSpeechRecognition.start();
}

export async function stopCaptionPipeline(): Promise<void> {
  unlistenCaption?.();
  unlistenCaption = null;
  webSpeechRecognition?.stop();
  webSpeechRecognition = null;
  useCaptions.getState().setCaptionBackend(null);
  await ipcInvoke("stop_caption_sidecar").catch(() => null);
}
