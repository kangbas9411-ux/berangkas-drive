import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, ShieldCheck, Tag, X } from 'lucide-react';
import { OWNER_EMAIL } from '../types/vault';

interface RegisterPricingModalProps {
  open: boolean;
  onClose: () => void;
  onProceedGoogleSignIn?: () => Promise<void> | void;
  isSigningIn?: boolean;
  authError?: string | null;
  registeredEmail?: string;
}

export const REGISTRATION_PRICE_LABEL = 'Rp 50.000';

export const RegisterPricingModal: React.FC<RegisterPricingModalProps> = ({
  open,
  onClose,
  onProceedGoogleSignIn,
  isSigningIn = false,
  authError = null,
  registeredEmail,
}) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopyConfirmation = async () => {
    const text = `Halo Admin BrankasDrive (${OWNER_EMAIL}),\nSaya sudah mendaftar di aplikasi BrankasDrive.\nEmail Google: ${
      registeredEmail || '-'
    }\nBiaya Pendaftaran: ${REGISTRATION_PRICE_LABEL}\nMohon aktifkan akses akun saya (ON) setelah pembayaran dikonfirmasi.`;

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-pricing-title"
    >
      <div className="w-full max-w-[360px] sm:max-w-md max-h-[88vh] flex flex-col overflow-hidden vault-popup-green rounded-2xl shadow-2xl">
        {/* Pinned Header */}
        <div className="px-4 py-3 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/85 border border-emerald-600/40 flex items-center justify-center text-emerald-700 shrink-0">
              <Tag className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="register-pricing-title"
                className="font-display text-base font-bold text-slate-900 truncate"
              >
                Pendaftaran BrankasDrive
              </h2>
              <p className="text-[11px] text-emerald-900/80">
                Aktivasi akun anggota resmi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup popup pendaftaran"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
          {/* Price Highlight Block */}
          <div className="p-4 rounded-2xl bg-white/95 border-2 border-emerald-600/60 text-center shadow-sm">
            <p className="text-xs font-semibold text-emerald-800 uppercase tracking-wide">
              Biaya Pendaftaran
            </p>
            <p className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 tabular-nums mt-1">
              {REGISTRATION_PRICE_LABEL}
            </p>
            <p className="text-xs font-medium text-slate-600 mt-1">
              50.000 rupiah · Aktivasi akses penuh ke aplikasi &amp; Google Drive
            </p>
          </div>

          {/* Benefits */}
          <div className="p-3.5 rounded-xl bg-white/85 border border-emerald-500/35 space-y-2">
            <p className="text-xs font-bold text-slate-900">
              Yang Anda Dapatkan:
            </p>
            <ul className="space-y-1.5 text-xs text-slate-800">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                <span>Enkripsi AES-256-GCM lokal &amp; kompresi Gzip lossless otomatis</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                <span>Kartu Foto, Video, URL, HTML, Data Pribadi + Kartu Kustom</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                <span>File tersimpan langsung di Google Drive pribadi Anda</span>
              </li>
            </ul>
          </div>

          {/* Steps */}
          <div className="p-3 rounded-xl bg-white/75 border border-emerald-500/30 flex items-start gap-2.5 text-xs text-slate-800 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900 mb-0.5">Alur Aktivasi:</p>
              <p>
                {registeredEmail
                  ? `Akun ${registeredEmail} sudah tercatat. Lakukan pembayaran ${REGISTRATION_PRICE_LABEL} ke admin (${OWNER_EMAIL}) agar akses diaktifkan (ON).`
                  : `Tekan tombol Daftar dengan Google, lalu selesaikan pembayaran ${REGISTRATION_PRICE_LABEL} ke admin (${OWNER_EMAIL}) untuk mengaktifkan akses (ON).`}
              </p>
            </div>
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs text-red-800 font-medium">
              {authError}
            </div>
          )}
        </div>

        {/* Pinned Footer */}
        <div className="px-4 py-3 border-t vault-popup-green-bar grid grid-cols-2 gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSigningIn}
            className="w-full px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary cursor-pointer"
          >
            Tutup
          </button>

          {registeredEmail ? (
            <button
              type="button"
              onClick={() => void handleCopyConfirmation()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-bold rounded-xl vault-btn-save cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Tersalin!' : 'Salin Info Daftar'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onProceedGoogleSignIn?.()}
              disabled={isSigningIn}
              className="w-full px-3 py-2 text-xs sm:text-sm font-bold rounded-xl vault-btn-save cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isSigningIn ? 'Menunggu Google...' : 'Daftar Sekarang'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
