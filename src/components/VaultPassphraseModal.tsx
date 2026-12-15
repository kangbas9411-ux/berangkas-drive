import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { VaultConfigRecord } from '../types/vault';
import { createPassphraseCanary, verifyPassphraseCanary } from '../lib/cryptoVault';

interface VaultPassphraseModalProps {
  existingConfig: VaultConfigRecord | null;
  onUnlocked: (
    passphrase: string,
    newCanary?: { canaryCiphertext: string; canarySalt: string; canaryIv: string }
  ) => Promise<void>;
  onOpenForgotPassword?: () => void;
  onCancel?: () => void;
  closable?: boolean;
}

export const VaultPassphraseModal: React.FC<VaultPassphraseModalProps> = ({
  existingConfig,
  onUnlocked,
  onOpenForgotPassword,
  onCancel,
  closable = false,
}) => {
  const isFirstSetup = !existingConfig;
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (passphrase.length < 8) {
      setError('Kata sandi brankas minimal 8 karakter agar kunci enkripsi AES-256 tetap kuat.');
      return;
    }

    if (isFirstSetup && passphrase !== confirmPassphrase) {
      setError('Konfirmasi kata sandi brankas tidak cocok.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (isFirstSetup) {
        const canary = await createPassphraseCanary(passphrase);
        await onUnlocked(passphrase, canary);
      } else {
        const valid = await verifyPassphraseCanary(
          passphrase,
          existingConfig.canaryCiphertext,
          existingConfig.canarySalt,
          existingConfig.canaryIv
        );
        if (!valid) {
          setError('Kata sandi brankas salah. Periksa kembali kata sandi enkripsi Anda.');
          setIsSubmitting(false);
          return;
        }
        await onUnlocked(passphrase);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka brankas.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-sm max-h-[88dvh] flex flex-col overflow-hidden vault-popup-green rounded-2xl shadow-2xl"
      >
        {/* Pinned Header */}
        <div className="px-4 py-3 border-b vault-popup-green-bar flex items-center gap-3 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-white/85 border border-emerald-500/50 flex items-center justify-center text-emerald-700 shrink-0">
            <KeyRound className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900 leading-tight truncate">
              {isFirstSetup ? 'Buat Kata Sandi Brankas' : 'Buka Kunci Brankas'}
            </h2>
            <p className="text-[11px] text-emerald-900/80 mt-0.5">
              Enkripsi lokal AES-256-GCM
            </p>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          <p className="text-xs text-slate-800 leading-relaxed">
            {isFirstSetup
              ? 'Kata sandi dipakai untuk mengenkripsi file sebelum disimpan ke Google Drive dan tidak pernah dikirim ke server.'
              : 'Masukkan kata sandi brankas untuk mengaktifkan enkripsi unggahan dan dekripsi unduhan.'}
          </p>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="vault-passphrase"
                className="block text-xs font-semibold text-slate-800"
              >
                Kata Sandi Brankas (min. 8 karakter)
              </label>
              {!isFirstSetup && onOpenForgotPassword && (
                <button
                  type="button"
                  onClick={onOpenForgotPassword}
                  className="text-[11px] font-bold text-emerald-900 hover:underline underline-offset-2 cursor-pointer"
                >
                  Lupa Sandi?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                id="vault-passphrase"
                type={showPass ? 'text' : 'password'}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                autoFocus
                required
                placeholder="Masukkan kata sandi..."
                className="w-full px-3 py-2 pr-9 text-sm bg-white/95 border border-emerald-600/40 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {isFirstSetup && (
            <div>
              <label
                htmlFor="vault-passphrase-confirm"
                className="block text-xs font-semibold text-slate-800 mb-1"
              >
                Ulangi Kata Sandi Brankas
              </label>
              <input
                id="vault-passphrase-confirm"
                type={showPass ? 'text' : 'password'}
                value={confirmPassphrase}
                onChange={(e) => setConfirmPassphrase(e.target.value)}
                required
                placeholder="Ketik ulang kata sandi..."
                className="w-full px-3 py-2 text-sm bg-white/95 border border-emerald-600/40 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-300 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="flex items-start gap-2 p-2.5 rounded-xl bg-white/75 border border-emerald-500/35 text-[11px] text-slate-800 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              Simpan kata sandi dengan baik. Tanpa kata sandi ini, file di Drive tidak dapat didekripsi.
            </span>
          </div>
        </div>

        {/* Pinned Footer - Both Buttons Side-by-Side & Always Visible */}
        <div
          className={`px-4 py-3 border-t vault-popup-green-bar shrink-0 ${
            closable && onCancel ? 'grid grid-cols-2 gap-2.5' : 'flex justify-end'
          }`}
        >
          {closable && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              className="w-full px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary cursor-pointer whitespace-nowrap"
            >
              Nanti Saja
            </button>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full px-3 py-2 text-xs sm:text-sm font-bold rounded-xl vault-btn-save transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isSubmitting
              ? 'Menyimpan...'
              : isFirstSetup
              ? 'Simpan Kata Sandi'
              : 'Buka Kunci'}
          </button>
        </div>
      </form>
    </div>
  );
};
