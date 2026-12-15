import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import { createPassphraseCanary } from '../lib/cryptoVault';
import { requestPasswordResetEmail } from '../lib/firebase';

interface ForgotPasswordModalProps {
  open: boolean;
  onClose: () => void;
  defaultEmail?: string;
  signedInEmail?: string | null;
  onVerifyWithGoogle?: (email: string) => Promise<boolean>;
  onResetVaultPassphrase?: (
    newPassphrase: string,
    canary: { canaryCiphertext: string; canarySalt: string; canaryIv: string }
  ) => Promise<void>;
  initialStep?: 'email' | 'reset';
}

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  open,
  onClose,
  defaultEmail = '',
  signedInEmail = null,
  onVerifyWithGoogle,
  onResetVaultPassphrase,
  initialStep = 'email',
}) => {
  const [step, setStep] = useState<'email' | 'reset' | 'done'>(initialStep);
  const [email, setEmail] = useState(defaultEmail || signedInEmail || '');
  const [isSending, setIsSending] = useState(false);
  const [emailResult, setEmailResult] = useState<{
    status: 'sent' | 'google_only';
    message: string;
  } | null>(null);
  const [isVerifyingGoogle, setIsVerifyingGoogle] = useState(false);

  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [isSavingPass, setIsSavingPass] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(initialStep);
    setEmail((prev) => defaultEmail || signedInEmail || prev || '');
    setError(null);
    setEmailResult(null);
    setNewPass('');
    setConfirmPass('');
  }, [open, initialStep, defaultEmail, signedInEmail]);

  if (!open) return null;

  const normalizedEmail = email.trim().toLowerCase();
  const isAlreadySignedInSameEmail = Boolean(
    signedInEmail &&
      normalizedEmail &&
      signedInEmail.trim().toLowerCase() === normalizedEmail
  );

  const handleSendResetEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setEmailResult(null);

    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Masukkan alamat email Google yang valid.');
      return;
    }

    setIsSending(true);
    try {
      const result = await requestPasswordResetEmail(normalizedEmail);
      setEmailResult(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal mengirim email ubah kata sandi.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleVerifyGoogleAndContinue = async () => {
    setError(null);
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Masukkan alamat email akun Anda terlebih dahulu.');
      return;
    }

    if (isAlreadySignedInSameEmail) {
      setStep('reset');
      return;
    }

    if (!onVerifyWithGoogle) {
      setError('Silakan masuk dengan akun Google Anda terlebih dahulu untuk mengubah sandi.');
      return;
    }

    setIsVerifyingGoogle(true);
    try {
      const verified = await onVerifyWithGoogle(normalizedEmail);
      if (verified) {
        setStep('reset');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memverifikasi kepemilikan email Google.'
      );
    } finally {
      setIsVerifyingGoogle(false);
    }
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPass.length < 8) {
      setError('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPass !== confirmPass) {
      setError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    if (!onResetVaultPassphrase) {
      setError('Sesi akun belum terhubung. Silakan verifikasi akun Google Anda terlebih dahulu.');
      return;
    }

    setIsSavingPass(true);
    try {
      const canary = await createPassphraseCanary(newPass);
      await onResetVaultPassphrase(newPass, canary);
      setStep('done');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan kata sandi baru.'
      );
    } finally {
      setIsSavingPass(false);
    }
  };

  const isInIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  return (
    <div
      data-guest-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forgot-password-title"
    >
      <div className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[88dvh] flex flex-col overflow-hidden vault-popup-green rounded-2xl shadow-2xl">
        {/* Pinned Header */}
        <div className="px-4 py-3 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/85 border border-emerald-600/40 flex items-center justify-center text-emerald-700 shrink-0">
              {step === 'email' ? (
                <Mail className="w-4 h-4" />
              ) : (
                <KeyRound className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="forgot-password-title"
                className="font-display text-base font-bold text-slate-900 truncate"
              >
                {step === 'done'
                  ? 'Kata Sandi Diperbarui'
                  : step === 'reset'
                  ? 'Buat Kata Sandi Baru'
                  : 'Lupa Kata Sandi'}
              </h2>
              <p className="text-[11px] text-emerald-900/80">
                {step === 'email'
                  ? 'Kirim tautan ubah sandi ke email akun Anda'
                  : step === 'reset'
                  ? 'Atur ulang kata sandi BrankasDrive'
                  : 'Akun dan brankas Anda siap digunakan'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup popup lupa sandi"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
          {step === 'email' && (
            <form id="forgot-email-form" onSubmit={handleSendResetEmail} className="space-y-3">
              <p className="text-xs text-slate-800 leading-relaxed">
                Masukkan alamat email akun Anda. Sistem akan mengirim pesan email berisi tautan untuk mengubah kata sandi ke kotak masuk akun tersebut.
              </p>

              <div>
                <label
                  htmlFor="forgot-email-input"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Alamat Email Akun
                </label>
                <input
                  id="forgot-email-input"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError(null);
                  }}
                  placeholder="nama@gmail.com"
                  className="w-full px-3.5 py-2 text-sm bg-white/95 border border-emerald-600/40 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {emailResult && (
                <div
                  className={`p-3 rounded-xl border text-xs leading-relaxed space-y-2 ${
                    emailResult.status === 'sent'
                      ? 'bg-white/90 border-emerald-600/50 text-slate-800'
                      : 'bg-amber-50 border-amber-300 text-amber-950'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        emailResult.status === 'sent' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    />
                    <p>{emailResult.message}</p>
                  </div>

                  {onVerifyWithGoogle && (
                    <button
                      type="button"
                      onClick={() => void handleVerifyGoogleAndContinue()}
                      disabled={isVerifyingGoogle}
                      className="w-full px-3 py-2 text-xs font-bold rounded-lg vault-btn-primary cursor-pointer disabled:opacity-60"
                    >
                      {isVerifyingGoogle
                        ? 'Memverifikasi akun Google...'
                        : isAlreadySignedInSameEmail
                        ? 'Lanjut Ubah Kata Sandi Brankas Sekarang →'
                        : 'Verifikasi Akun Google & Ubah Sandi Sekarang →'}
                    </button>
                  )}
                </div>
              )}

              {!emailResult && onVerifyWithGoogle && isAlreadySignedInSameEmail && (
                <div className="p-2.5 rounded-xl bg-white/75 border border-emerald-500/35 flex items-center justify-between gap-2 text-xs text-slate-800">
                  <span>Email sudah terverifikasi di sesi ini.</span>
                  <button
                    type="button"
                    onClick={() => setStep('reset')}
                    className="font-bold text-emerald-800 hover:underline underline-offset-2 cursor-pointer shrink-0"
                  >
                    Langsung Ubah →
                  </button>
                </div>
              )}

              {error && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2">
                  <p>{error}</p>
                  {isInIframe && (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '#'}
                      target="_top"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center w-full px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-amber-400 text-amber-950 hover:bg-amber-100"
                    >
                      Buka di Tab Penuh Chrome
                    </a>
                  )}
                </div>
              )}
            </form>
          )}

          {step === 'reset' && (
            <form id="forgot-reset-form" onSubmit={handleSaveNewPassword} className="space-y-3">
              <div className="p-2.5 rounded-xl bg-white/85 border border-emerald-500/40 text-xs text-slate-800">
                Email terverifikasi:{' '}
                <span className="font-mono font-semibold text-emerald-900">
                  {signedInEmail || normalizedEmail}
                </span>
              </div>

              <div>
                <label
                  htmlFor="forgot-new-pass"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Kata Sandi Baru (min. 8 karakter)
                </label>
                <div className="relative">
                  <input
                    id="forgot-new-pass"
                    type={showPass ? 'text' : 'password'}
                    value={newPass}
                    onChange={(e) => {
                      setNewPass(e.target.value);
                      setError(null);
                    }}
                    required
                    autoFocus
                    placeholder="Masukkan kata sandi baru..."
                    className="w-full px-3.5 py-2 pr-9 text-sm bg-white/95 border border-emerald-600/40 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="forgot-confirm-pass"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Ulangi Kata Sandi Baru
                </label>
                <input
                  id="forgot-confirm-pass"
                  type={showPass ? 'text' : 'password'}
                  value={confirmPass}
                  onChange={(e) => {
                    setConfirmPass(e.target.value);
                    setError(null);
                  }}
                  required
                  placeholder="Ketik ulang kata sandi baru..."
                  className="w-full px-3.5 py-2 text-sm bg-white/95 border border-emerald-600/40 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-white/75 border border-emerald-500/35 text-[11px] text-slate-800 leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  Kata sandi baru mengamankan unggahan berikutnya. File lama yang sudah terenkripsi sebelumnya tetap memakai kata sandi saat file tersebut diunggah.
                </span>
              </div>

              {error && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950">
                  {error}
                </div>
              )}
            </form>
          )}

          {step === 'done' && (
            <div className="p-4 rounded-xl bg-white/90 border border-emerald-500/50 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto" />
              <p className="text-sm font-bold text-slate-900">
                Kata sandi berhasil diperbarui!
              </p>
              <p className="text-xs text-slate-700 leading-relaxed">
                Kata sandi brankas baru Anda sudah aktif dan langsung terbuka di sesi ini.
              </p>
            </div>
          )}
        </div>

        {/* Pinned Footer */}
        <div
          className={`px-4 py-3 border-t vault-popup-green-bar shrink-0 ${
            step === 'done' ? 'flex justify-end' : 'grid grid-cols-2 gap-2.5'
          }`}
        >
          {step === 'done' ? (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs sm:text-sm font-bold rounded-xl vault-btn-save cursor-pointer"
            >
              Selesai
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={step === 'reset' ? () => setStep('email') : onClose}
                disabled={isSending || isSavingPass || isVerifyingGoogle}
                className="w-full px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary cursor-pointer"
              >
                {step === 'reset' ? 'Kembali' : 'Tutup'}
              </button>
              {step === 'email' ? (
                <button
                  type="submit"
                  form="forgot-email-form"
                  disabled={isSending}
                  className="w-full px-3 py-2 text-xs sm:text-sm font-bold rounded-xl vault-btn-save cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {isSending ? 'Mengirim...' : 'Kirim Email Sandi'}
                </button>
              ) : (
                <button
                  type="submit"
                  form="forgot-reset-form"
                  disabled={isSavingPass}
                  className="w-full px-3 py-2 text-xs sm:text-sm font-bold rounded-xl vault-btn-save cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {isSavingPass ? 'Menyimpan...' : 'Simpan Sandi Baru'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
