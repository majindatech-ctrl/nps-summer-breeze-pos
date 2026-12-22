import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../utils/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-[#C9A227]/60 bg-[#C9A227]/15 text-[#F5EEDD] font-bold hover:bg-[#C9A227]/25 transition ${
          compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
        }`}
        title="Install Waiter / POS App on this device"
      >
        <Download className="h-3.5 w-3.5 text-[#E5C76B]" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-[#C9A227]/60 bg-[#C9A227]/15 text-[#F5EEDD] font-bold hover:bg-[#C9A227]/25 transition ${
            compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
          }`}
        >
          <Download className="h-3.5 w-3.5 text-[#E5C76B]" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-[#C9A227]/40 bg-[#0B3D2E] p-5 text-[#F5EEDD] shadow-2xl">
              <h3 className="text-base font-bold text-[#E5C76B]">
                Install NPS Summerbreeze on iPhone / iPad
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#F5EEDD]/90">
                1. Tap the <strong>Share</strong> icon in Safari.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-[#C9A227] py-2 text-xs font-bold text-[#0B3D2E] hover:bg-[#E5C76B]"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
