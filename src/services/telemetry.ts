import { ipcInvoke } from "./ipc";

export type TelemetryConsent = "granted" | "denied" | "pending";

const CONSENT_KEY = "telemetry-consent";

export async function getConsent(): Promise<TelemetryConsent> {
  try {
    const value = await ipcInvoke<string | null>("plugin:store|get", { key: CONSENT_KEY });
    if (value === "granted" || value === "denied") return value;
  } catch { /* store not ready yet */ }
  return "pending";
}

export async function setConsent(consent: "granted" | "denied"): Promise<void> {
  await ipcInvoke("plugin:store|set", { key: CONSENT_KEY, value: consent }).catch(() => null);
  await ipcInvoke("plugin:store|save", {}).catch(() => null);
}

interface TelemetryEvent {
  event: string;
  properties?: Record<string, unknown>;
}

/** Lightweight PostHog capture — no-op when telemetry is denied or endpoint is unset */
export function capture(event: string, properties?: Record<string, unknown>): void {
  const endpoint = (import.meta as unknown as { env: Record<string, string> }).env.VITE_POSTHOG_HOST;
  const apiKey = (import.meta as unknown as { env: Record<string, string> }).env.VITE_POSTHOG_KEY;
  if (!endpoint || !apiKey) return;

  getConsent().then((consent) => {
    if (consent !== "granted") return;
    const payload: TelemetryEvent = { event, properties: { ...properties, $lib: "educast-studio" } };
    fetch(`${endpoint}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: apiKey, ...payload }),
    }).catch(() => null);
  });
}

/** Lightweight Sentry-style error reporter — no-op when telemetry is denied or DSN is unset */
export function reportError(error: Error, context?: Record<string, unknown>): void {
  const dsn = (import.meta as unknown as { env: Record<string, string> }).env.VITE_SENTRY_DSN;
  if (!dsn) return;

  getConsent().then((consent) => {
    if (consent !== "granted") return;
    const payload = {
      exception: { values: [{ type: error.name, value: error.message, stacktrace: { frames: [] } }] },
      extra: context,
      platform: "javascript",
    };
    // Sentry envelope endpoint derived from DSN
    const url = dsn.replace(/^(https?:\/\/)([^@]+@)(.+)\/(\d+)$/, "$1$3/api/$4/store/");
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Sentry-Auth": `Sentry sentry_key=${dsn.split("@")[0].split("//")[1]}` },
      body: JSON.stringify(payload),
    }).catch(() => null);
  });
}

/** Global error boundary handler — call once at app startup */
export function installErrorReporter(): void {
  window.addEventListener("unhandledrejection", (e) => {
    reportError(e.reason instanceof Error ? e.reason : new Error(String(e.reason)));
  });
  window.onerror = (msg, _src, _line, _col, error) => {
    if (error) reportError(error);
    else reportError(new Error(String(msg)));
  };
}
