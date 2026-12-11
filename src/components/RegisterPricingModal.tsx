import React, { useState } from 'react';
import {
  ArrowRight,
  Coffee,
  Download,
  X,
} from 'lucide-react';

interface RegisterPricingModalProps {
  open: boolean;
  onClose: () => void;
  onProceedGoogleSignIn?: () => Promise<void> | void;
  isSigningIn?: boolean;
  authError?: string | null;
  registeredEmail?: string;
}

export const REGISTRATION_PRICE_LABEL = 'Seikhlasnya';

const QRIS_IMAGE_URL = '/src/assets/images/qris_brankasdrive.png';

const NOMINAL_OPTIONS = [
  { id: '5k', label: 'Rp 5.000' },
  { id: '10k', label: 'Rp 10.000' },
  { id: '25k', label: 'Rp 25.000' },
  { id: '50k', label: 'Rp 50.000' },
  { id: '100k', label: 'Rp 100.000' },
  { id: 'seikhlasnya', label: 'Seikhlasnya' },
] as const;

export const RegisterPricingModal: React.FC<RegisterPricingModalProps> = ({
  open,
  onClose,
  isSigningIn = false,
  authError = null,
}) => {
  const [selectedNominal, setSelectedNominal] = useState<string>('seikhlasnya');
  const [downloaded, setDownloaded] = useState(false);

  if (!open) return null;

  const handleDownloadQris = async () => {
    try {
      const response = await fetch(QRIS_IMAGE_URL);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'QRIS-BrankasDrive.png';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setDownloaded(true);
      setTimeout(() => setDownloaded(false), 2500);
    } catch {
      const anchor = document.createElement('a');
      anchor.href = QRIS_IMAGE_URL;
      anchor.download = 'QRIS-BrankasDrive.png';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-pricing-title"
    >
      <div className="w-full max-w-[360px] sm:max-w-md max-h-[90vh] flex flex-col overflow-hidden vault-popup-green rounded-2xl shadow-2xl">
        {/* Pinned Header */}
        <div className="px-4 py-3 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/85 border border-emerald-600/40 flex items-center justify-center text-emerald-700 shrink-0">
              <Coffee className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="register-pricing-title"
                className="font-display text-base font-bold text-slate-900 truncate"
              >
                BrankasDrive · {REGISTRATION_PRICE_LABEL}
              </h2>
              <p className="text-[11px] text-emerald-900/80">
                Penyimpanan terkompresi &amp; terenkripsi · Dukungan sukarela
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup popup pendaftaran QRIS"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
          <div className="text-center">
            <p className="font-display text-lg sm:text-xl font-extrabold text-emerald-950">
              Dukung Seikhlasnya via QRIS
            </p>
            <p className="text-xs text-slate-700 mt-0.5">
              Scan QRIS di bawah ini atau tekan Lanjut untuk masuk ke aplikasi.
            </p>
          </div>

          {/* White QRIS Card */}
          <div className="mx-auto max-w-[270px] rounded-2xl bg-white border-2 border-emerald-600/50 p-3.5 text-center shadow-md">
            <p className="font-display text-sm font-extrabold tracking-wide text-slate-900">
              BRANKASDRIVE
            </p>
            <p className="text-[11px] text-slate-500 mb-2">
              QRIS Nasional · admin@kangbas.my.id
            </p>
            <div className="bg-white rounded-xl p-1 border border-slate-200 inline-block">
              <img
                src={QRIS_IMAGE_URL}
                alt="QRIS pembayaran seikhlasnya BrankasDrive"
                referrerPolicy="no-referrer"
                className="w-48 h-48 mx-auto object-contain rounded-lg"
              />
            </div>
          </div>

          {/* Simpan QRIS & Tombol Lanjut tepat di bagian bawah QRIS */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleDownloadQris()}
              disabled={isSigningIn}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>{downloaded ? 'QRIS Tersimpan!' : 'Simpan QRIS'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              disabled={isSigningIn}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-bold rounded-xl vault-btn-save cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <span>Lanjut</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Nominal Chips */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 pb-1">
            {NOMINAL_OPTIONS.map((item) => {
              const active = selectedNominal === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedNominal(item.id)}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-700 text-white border-emerald-800 shadow-sm'
                      : 'bg-white/85 text-slate-800 border-emerald-600/35 hover:bg-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs text-red-800 font-medium">
              {authError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
