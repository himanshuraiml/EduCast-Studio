import { useState, useEffect, useMemo } from "react";
import QRCode from "qrcode";
import { useCompanionBridge } from "../../store/useCompanionBridge";
import { getLocalIp } from "../../services/nativeDevices";

interface CompanionPairModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function CompanionPairModal({ isOpen, onClose }: CompanionPairModalProps) {
  const { sessionId, isConnected, connectedDeviceName } = useCompanionBridge();
  const [copied, setCopied] = useState(false);
  const [hostIp, setHostIp] = useState<string>("localhost");
  const [port, setPort] = useState<string>("1420");
  const [isEditingIp, setIsEditingIp] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  // Auto-detect local Wi-Fi / LAN IP from backend
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    getLocalIp()
      .then((ip) => {
        if (alive && ip && ip !== "127.0.0.1") {
          setHostIp(ip);
        }
      })
      .catch(() => {});

    // Try port from window.location or default 1420
    if (window.location.port) {
      setPort(window.location.port);
    }

    return () => {
      alive = false;
    };
  }, [isOpen]);

  // Determine full URL for the companion tablet
  const pairUrl = useMemo(() => {
    return `http://${hostIp}:${port}/#/companion?session=${sessionId}`;
  }, [hostIp, port, sessionId]);

  // Generate standard QR code data URL (with proper quiet zone for iOS Camera scanning)
  useEffect(() => {
    if (!pairUrl) return;
    let alive = true;
    QRCode.toDataURL(pairUrl, {
      margin: 3,
      width: 280,
      color: {
        dark: "#0b1120",
        light: "#ffffff",
      },
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (alive) setQrDataUrl(url);
      })
      .catch((err) => {
        console.error("QRCode generation error:", err);
      });

    return () => {
      alive = false;
    };
  }, [pairUrl]);

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(pairUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenLocalTab = () => {
    window.open(pairUrl, "_blank", "width=1024,height=768");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 select-none">
      <div className="relative w-full max-w-md rounded-2xl bg-[#0f172a] border border-cyan-500/30 p-6 shadow-2xl text-white">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/20 text-cyan-400 flex items-center justify-center border border-cyan-500/30">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="4" y="2" width="16" height="20" rx="2" ry="2" />
                <line x1="12" y1="18" x2="12.01" y2="18" />
              </svg>
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">iPad / Tablet Companion</h3>
              <p className="text-xs text-slate-400">Zero-install Apple Pencil chalkboard & deck</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Connection Status Banner */}
        <div className="my-3">
          {isConnected ? (
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-400 text-xs font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Connected: <strong>{connectedDeviceName || "iPad"}</strong></span>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 text-xs">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
              <span>Scan QR code with iPad Camera on the same Wi-Fi</span>
            </div>
          )}
        </div>

        {/* QR Code Container */}
        <div className="flex flex-col items-center justify-center p-3 rounded-xl bg-slate-900/90 border border-white/10 my-2">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="Scan QR Code"
              className="w-56 h-56 rounded-xl bg-white p-2 shadow-xl"
            />
          ) : (
            <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-400">
              Generating Scannable QR Code...
            </div>
          )}

          {/* Wi-Fi IP / URL Display */}
          <div className="mt-3 flex items-center gap-2 w-full">
            {isEditingIp ? (
              <div className="flex items-center gap-1.5 flex-1 bg-slate-950 border border-cyan-500/50 rounded-lg px-2 py-1">
                <span className="text-slate-400 text-xs">http://</span>
                <input
                  type="text"
                  value={hostIp}
                  onChange={(e) => setHostIp(e.target.value.trim())}
                  placeholder="192.168.1.x"
                  className="flex-1 bg-transparent text-xs text-cyan-300 font-mono outline-none"
                />
                <span className="text-slate-400 text-xs">:</span>
                <input
                  type="text"
                  value={port}
                  onChange={(e) => setPort(e.target.value.trim())}
                  className="w-12 bg-transparent text-xs text-cyan-300 font-mono outline-none"
                />
                <button
                  onClick={() => setIsEditingIp(false)}
                  className="text-xs text-cyan-400 font-bold px-1.5 hover:underline"
                >
                  OK
                </button>
              </div>
            ) : (
              <input
                type="text"
                readOnly
                value={pairUrl}
                className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 font-mono select-all truncate"
              />
            )}

            <button
              onClick={() => setIsEditingIp((prev) => !prev)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-colors shrink-0"
              title="Edit Wi-Fi IP manually"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
            </button>

            <button
              onClick={handleCopy}
              className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs transition-colors shrink-0"
            >
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
        </div>

        {/* Instructions */}
        <div className="space-y-1.5 text-xs text-slate-400 my-3">
          <div className="flex items-center gap-2">
            <span className="w-4 h-4 rounded-full bg-slate-800 text-cyan-400 flex items-center justify-center font-bold text-[10px]">1</span>
            <span>Ensure iPad and Mac are connected to the same Wi-Fi.</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-4 h-4 rounded-full bg-slate-800 text-cyan-400 flex items-center justify-center font-bold text-[10px]">2</span>
            <span>Scan QR code with iPad Camera or open link in Safari.</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-4 h-4 rounded-full bg-slate-800 text-cyan-400 flex items-center justify-center font-bold text-[10px]">3</span>
            <span>Offline wired USB: Connect iPad via USB cable & use personal hotspot.</span>
          </div>
        </div>

        {/* Action Button: Test in Browser */}
        <div className="flex gap-2 pt-1 border-t border-slate-800/80">
          <button
            onClick={handleOpenLocalTab}
            className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-700 transition-colors"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
            <span>Test on This Mac</span>
          </button>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
