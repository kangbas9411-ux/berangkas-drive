import React, { useEffect, useRef, useState } from 'react';
import { Coffee, Eye, EyeOff, KeyRound, LockKeyhole, QrCode } from 'lucide-react';
import { ForgotPasswordModal } from './ForgotPasswordModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';
import { RegisterPricingModal } from './RegisterPricingModal';
import { AppSettingsRecord } from '../types/vault';

interface LandingAuthViewProps {
  onSignIn: (initialPassphrase?: string) => Promise<boolean>;
  onResetPasswordAfterVerify?: (
    email: string,
    newPassphrase: string,
    canary: { canaryCiphertext: string; canarySalt: string; canaryIv: string }
  ) => Promise<void>;
  onVerifyGoogleForReset?: (email: string) => Promise<boolean>;
  isSigningIn: boolean;
  authError: string | null;
  appSettings: AppSettingsRecord;
  initialQrisOpen?: boolean;
  onDismissStartupQris?: () => void;
}

const VAULT_IMAGE_URL = '/src/assets/images/vault_chain_padlock_1796006000869.jpg';

export const LandingAuthView: React.FC<LandingAuthViewProps> = ({
  onSignIn,
  onResetPasswordAfterVerify,
  onVerifyGoogleForReset,
  isSigningIn,
  authError,
  appSettings,
  initialQrisOpen = true,
  onDismissStartupQris,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [vaultPassword, setVaultPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [registerOpen, setRegisterOpen] = useState(initialQrisOpen);
  const [forgotOpen, setForgotOpen] = useState(false);
  const clickGuardRef = useRef(false);

  useEffect(() => {
    if (initialQrisOpen) {
      setRegisterOpen(true);
    }
  }, [initialQrisOpen]);

  const handleCloseQris = () => {
    if (isSigningIn) return;
    setRegisterOpen(false);
    onDismissStartupQris?.();
  };

  const handleSubmit = async (e?: React.FormEvent): Promise<boolean> => {
    e?.preventDefault();
    if (isSigningIn || clickGuardRef.current) {
      return false;
    }
    setLocalError(null);
    const trimmed = vaultPassword;
    if (trimmed.length > 0 && trimmed.length < 8) {
      setLocalError('Kata sandi brankas minimal 8 karakter (atau kosongkan untuk diatur nanti).');
      return false;
    }
    clickGuardRef.current = true;
    try {
      return await onSignIn(trimmed.length >= 8 ? trimmed : undefined);
    } finally {
      clickGuardRef.current = false;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar Contract - Colorful Translucent */}
      <header className="vault-topbar-glass sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#beranda"
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
          >
            {appSettings.brandTitle}
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-white/90">
            <a
              href="#arsitektur"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Arsitektur
            </a>
            <a
              href="#kompresi"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Kompresi ke Drive
            </a>
            <a
              href="#enkripsi"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Enkripsi
            </a>
            <a
              href="#keunggulan-menu"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Banyak Menu
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSubmit()}
              disabled={isSigningIn}
              className="px-4 py-2 text-sm font-semibold rounded-xl vault-btn-save whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isSigningIn ? 'Menghubungkan...' : 'Masuk dengan Google'}
            </button>
            <PWAInstallButton variant="topbar" />
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              title="Uang Kopi · Tampilkan QRIS"
              aria-label="Tampilkan QRIS Uang Kopi"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-amber-100 bg-amber-500/20 border border-amber-300/45 rounded-xl hover:bg-amber-500/35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Coffee className="w-4 h-4 text-amber-300" />
              <span className="hidden sm:inline">QRIS</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="beranda" className="flex-1">
        <section className="max-w-7xl mx-auto px-6 py-12 lg:py-16">
          <div
            className={
              appSettings.landingLayout === 'centered'
                ? 'max-w-3xl mx-auto flex flex-col items-center text-center gap-10'
                : 'grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch'
            }
          >
            {/* Main Hero Column */}
            <div
              className={
                appSettings.landingLayout === 'centered'
                  ? 'w-full flex flex-col items-center justify-center'
                  : 'lg:col-span-7 flex flex-col justify-center'
              }
            >
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-3">
                {appSettings.heroBadge}
              </p>
              <h1
                className="font-display font-bold text-slate-900 dark:text-white tracking-tight leading-[1.1] mb-4"
                style={{ fontSize: 'clamp(2.15rem, 3.6vw, 3.15rem)', textWrap: 'balance' }}
              >
                {appSettings.heroTitle}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl mb-7">
                {appSettings.heroSubtitle}
              </p>

              {/* Unified Login Box: Google on top, Kata Sandi directly below */}
              <form
                onSubmit={handleSubmit}
                className="max-w-md w-full text-left bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 mb-6 shadow-lg"
              >
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    1. Kotak QRIS Seikhlasnya &amp; Masuk dengan Google
                  </p>
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setRegisterOpen(true)}
                      disabled={isSigningIn}
                      className="w-full inline-flex items-center justify-between gap-3 px-4 py-2.5 text-sm font-bold rounded-xl vault-btn-save cursor-pointer disabled:opacity-60"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Coffee className="w-4 h-4 shrink-0" />
                        <span>Dukung Seikhlasnya · Lihat QRIS</span>
                      </span>
                      <QrCode className="w-4 h-4 shrink-0" />
                    </button>
                    <div className="w-full [&>.gsi-material-button]:w-full">
                      <GoogleSignInButton
                        onClick={() => handleSubmit()}
                        disabled={isSigningIn}
                        label="Masuk dengan Google"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="landing-vault-password"
                      className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>2. Kata Sandi Brankas</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setForgotOpen(true)}
                      className="text-xs font-semibold text-blue-600 dark:text-emerald-400 hover:underline underline-offset-4 cursor-pointer"
                    >
                      Lupa Sandi?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="landing-vault-password"
                      type={showPassword ? 'text' : 'password'}
                      value={vaultPassword}
                      onChange={(e) => {
                        setVaultPassword(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="Masukkan kata sandi enkripsi (min. 8 karakter)"
                      autoComplete="current-password"
                      className="w-full px-3.5 py-2.5 pr-10 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                    Isi kata sandi sebelum klik Masuk dengan Google untuk langsung membuka kunci enkripsi. Jika lupa sandi, klik <strong>Lupa Sandi?</strong> untuk menerima email ubah sandi.
                  </p>
                </div>

                {(localError || authError) && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-300">
                    {localError || authError}
                  </div>
                )}
              </form>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
                <span>Kompresi Gzip ke Google Drive</span>
                <span aria-hidden="true">·</span>
                <span>AES-256-GCM Zero-Knowledge</span>
                <span aria-hidden="true">·</span>
                <span>Verifikasi SHA-256</span>
              </div>
            </div>

            {/* Visual Column */}
            <div
              className={
                appSettings.landingLayout === 'centered'
                  ? 'w-full max-w-xl'
                  : appSettings.landingLayout === 'split-left'
                  ? 'lg:col-span-5 lg:order-first'
                  : 'lg:col-span-5'
              }
            >
              <div className="h-full min-h-[320px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
                {!imgFailed ? (
                  <img
                    src={VAULT_IMAGE_URL}
                    alt="Berangkas baja yang dipitari rantai besi dan dikunci gembok pengaman"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[320px] bg-gradient-to-br from-slate-900 to-slate-800 flex flex-col items-center justify-center p-8 text-center">
                    <LockKeyhole className="w-10 h-10 text-blue-400 mb-3" />
                    <p className="font-display font-semibold text-white">
                      Arsitektur {appSettings.brandTitle}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Enkripsi lokal sebelum sinkronisasi ke Google Drive
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 5-Column Pipeline & Capacity Strip */}
        <section id="arsitektur" className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0E1420]">
          <div className="max-w-7xl mx-auto px-6 py-12">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
              <div id="kompresi" className="pt-2">
                <p className="font-mono text-xs text-blue-600 dark:text-blue-400 mb-2">01 · Kompresi ke Drive</p>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-2">
                  Dikompresi Lalu Masuk Drive
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  File Anda otomatis dikompresi lossless sebelum dienkripsi, lalu langsung masuk ke
                  Google Drive pribadi Anda tanpa mengurangi satu bit pun kualitas data.
                </p>
              </div>

              <div id="enkripsi" className="pt-2">
                <p className="font-mono text-xs text-blue-600 dark:text-blue-400 mb-2">02 · Enkripsi AES-256-GCM</p>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-2">
                  Terkunci Rapat di Drive
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Di Google Drive hanya tersimpan kontainer terenkripsi. Tanpa kata sandi
                  brankas Anda, isi maupun nama file asli tidak bisa dibuka.
                </p>
              </div>

              <div className="pt-2">
                <p className="font-mono text-xs text-blue-600 dark:text-blue-400 mb-2">03 · Kartu Menu Brankas</p>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-2">
                  Foto, Video, URL, HTML &amp; Kustom
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Kelompokkan file serta catatan rahasia ke kartu terstruktur dan buat kartu menu
                  baru sesuai kebutuhan Anda sendiri.
                </p>
              </div>

              <div id="keunggulan-menu" className="pt-2">
                <p className="font-mono text-xs text-blue-600 dark:text-blue-400 mb-2">
                  {appSettings.feature4Badge}
                </p>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-2">
                  {appSettings.feature4Title}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {appSettings.feature4Desc}
                </p>
              </div>

              <div id="kapasitas-drive" className="pt-2">
                <p className="font-mono text-xs text-blue-600 dark:text-blue-400 mb-2">
                  05 · Kapasitas 15 GB – 2 TB+
                </p>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-2">
                  Mengikuti Kuota Google Drive Anda
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Dapatkan ruang simpan mulai 15 GB gratis hingga 100 GB – 2 TB+ sesuai akun Google
                  Drive Anda tanpa batasan kuota aplikasi, makin lega berkat kompresi lossless.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#090D16] py-6">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>{appSettings.footerText}</span>
          <span>Akses Google Drive hanya digunakan atas izin pengguna</span>
        </div>
      </footer>

      <RegisterPricingModal
        open={registerOpen}
        onClose={handleCloseQris}
        isSigningIn={isSigningIn}
        authError={localError || authError}
        onProceedGoogleSignIn={async () => {
          const ok = await handleSubmit();
          if (ok) {
            setRegisterOpen(false);
            onDismissStartupQris?.();
          }
        }}
      />

      <ForgotPasswordModal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        onVerifyWithGoogle={onVerifyGoogleForReset}
        onResetVaultPassphrase={
          onResetPasswordAfterVerify
            ? async (newPass, canary) => {
                await onResetPasswordAfterVerify('', newPass, canary);
              }
            : undefined
        }
      />

      <OfflineIndicator />
    </div>
  );
};
