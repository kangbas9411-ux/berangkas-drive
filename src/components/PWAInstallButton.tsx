import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'topbar' | 'menu';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'topbar' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Pasang aplikasi agar bisa dibuka cepat & offline"
        className={
          variant === 'menu'
            ? 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold rounded-xl vault-btn-primary cursor-pointer'
            : 'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-white/15 border border-white/35 rounded-xl hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-3.5 h-3.5" />
        <span>Pasang App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          title="Cara pasang di iPhone / iPad"
          className={
            variant === 'menu'
              ? 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-xl vault-btn-secondary cursor-pointer'
              : 'inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-white bg-white/15 border border-white/35 rounded-xl hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap shrink-0'
          }
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Pasang iOS</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/60 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl vault-popup-green p-5 shadow-2xl space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Pasang di iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan"
                  className="p-1 rounded-lg text-slate-700 hover:bg-white/60 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-800 leading-relaxed">
                1. Tekan ikon <strong>Bagikan (Share)</strong> pada bilah Safari.<br />
                2. Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.<br />
                3. Buka BrankasDrive langsung dari layar utama, mendukung mode offline.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 text-xs font-bold rounded-xl vault-btn-save cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
