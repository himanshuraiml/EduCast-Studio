import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { getConsent, setConsent, installErrorReporter, type TelemetryConsent } from "../../services/telemetry";

export default function TelemetryBanner() {
  const [consent, setConsentState] = useState<TelemetryConsent | null>(null);

  useEffect(() => {
    getConsent().then((c) => {
      setConsentState(c);
      if (c === "granted") installErrorReporter();
    });
  }, []);

  async function handleAccept() {
    await setConsent("granted");
    installErrorReporter();
    setConsentState("granted");
  }

  async function handleDecline() {
    await setConsent("denied");
    setConsentState("denied");
  }

  return (
    <AnimatePresence>
      {consent === "pending" && (
        <motion.div
          key="telemetry-banner"
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 40 }}
          role="dialog"
          aria-label="Telemetry consent"
          aria-modal="false"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-start gap-4 px-5 py-4 bg-[var(--g1)] border border-[var(--ln)] rounded-xl shadow-2xl max-w-lg w-[calc(100%-2rem)]"
        >
          <div className="text-2xl shrink-0" aria-hidden="true">📊</div>
          <div className="flex flex-col gap-2 min-w-0">
            <p className="text-sm font-semibold text-[var(--t0)]">
              Help improve EduCast Studio
            </p>
            <p className="text-xs text-[var(--t2)] leading-relaxed">
              We'd like to collect anonymous crash reports and usage data to fix bugs and
              improve the app. No personally identifiable information is ever collected.
              You can change this in Settings at any time.
            </p>
            <div className="flex items-center gap-2 mt-1">
              <button
                onClick={handleAccept}
                className="px-4 py-1.5 bg-[var(--sel)] text-[var(--on-sel)] text-xs font-semibold rounded hover:brightness-105 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sel)]"
              >
                Allow
              </button>
              <button
                onClick={handleDecline}
                className="px-4 py-1.5 bg-[var(--g3)] border border-[var(--ln2)] text-[var(--t2)] text-xs rounded hover:text-[var(--t0)] hover:border-[var(--sel-l)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sel)]"
              >
                No thanks
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
