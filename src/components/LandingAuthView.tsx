import React, { useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, LockKeyhole, UserPlus } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import { RegisterPricingModal } from './RegisterPricingModal';

interface LandingAuthViewProps {
  onSignIn: (initialPassphrase?: string) => Promise<boolean>;
  isSigningIn: boolean;
  authError: string | null;
}

const VAULT_IMAGE_URL = '/src/assets/images/vault_security_architecture_1795883225963.jpg';

export const LandingAuthView: React.FC<LandingAuthViewProps> = ({
  onSignIn,
  isSigningIn,
  authError,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [vaultPassword, setVaultPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const clickGuardRef = useRef(false);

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
            BrankasDrive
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
              Kompresi
            </a>
            <a
              href="#enkripsi"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Enkripsi
            </a>
            <a
              href="#kontrol-akses"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Kontrol Admin
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-bold rounded-xl vault-btn-secondary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Daftar</span>
            </button>
            <button
              type="button"
              onClick={() => handleSubmit()}
              disabled={isSigningIn}
              className="px-4 py-2 text-sm font-semibold rounded-xl vault-btn-save whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isSigningIn ? 'Menghubungkan...' : 'Masuk dengan Google'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="beranda" className="flex-1">
        <section className="max-w-7xl mx-auto px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            {/* Left column */}
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-3">
                Penyimpanan Terkompresi &amp; Terenkripsi di Google Drive
              </p>
              <h1
                className="font-display font-bold text-slate-900 dark:text-white tracking-tight leading-[1.1] mb-4"
                style={{ fontSize: 'clamp(2.15rem, 3.6vw, 3.15rem)', textWrap: 'balance' }}
              >
                Berangkas file pribadi yang ringkas di Drive, identik saat diunduh.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl mb-7">
                Simpan Foto, Video, URL, HTML, hingga Data Pribadi ke Google Drive dalam kondisi
                terkompresi lossless dan terenkripsi AES-256-GCM.
              </p>

              {/* Unified Login Box: Google on top, Kata Sandi directly below */}
              <form
                onSubmit={handleSubmit}
                className="max-w-md w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 mb-6 shadow-lg"
              >
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    1. Masuk atau Daftar Pengguna Baru
                  </p>
                  <div className="space-y-2.5">
                    <div className="w-full [&>.gsi-material-button]:w-full">
                      <GoogleSignInButton
                        onClick={() => handleSubmit()}
                        disabled={isSigningIn}
                        label="Masuk dengan Google"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setRegisterOpen(true)}
                      disabled={isSigningIn}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold rounded-xl vault-btn-save cursor-pointer disabled:opacity-60"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>Daftar Pengguna Baru</span>
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label
                    htmlFor="landing-vault-password"
                    className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>2. Kata Sandi Brankas</span>
                  </label>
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
                    Isi kata sandi sebelum klik Masuk dengan Google untuk langsung membuka kunci
                    enkripsi AES-256-GCM Anda.
                  </p>
                </div>

                {(localError || authError) && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-300">
                    {localError || authError}
                  </div>
                )}
              </form>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
                <span>AES-256-GCM Zero-Knowledge</span>
                <span aria-hidden="true">·</span>
                <span>Kompresi Gzip Lossless</span>
                <span aria-hidden="true">·</span>
                <span>Verifikasi SHA-256</span>
              </div>
            </div>

            {/* Right column */}
            <div className="lg:col-span-5">
              <div className="h-full min-h-[320px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
                {!imgFailed ? (
                  <img
                    src={VAULT_IMAGE_URL}
                    alt="Mekanisme penguncian berangkas titanium presisi tinggi"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[320px] bg-gradient-to-br from-slate-900 to-slate-800 flex flex-col items-center justify-center p-8 text-center">
                    <LockKeyhole className="w-10 h-10 text-blue-400 mb-3" />
                    <p className="font-display font-semibold text-white">
                      Arsitektur BrankasDrive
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

        {/* 4-Column Pipeline & Governance Strip */}
        <section id="arsitektur" className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0E1420]">
          <div className="max-w-7xl mx-auto px-6 py-12">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
              <div id="kompresi" className="pt-2">
                <p className="font-mono text-xs text-blue-600 dark:text-blue-400 mb-2">01 · Kompresi Lossless</p>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-2">
                  Hemat Ruang Google Drive
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  File dikompresi dengan Gzip tingkat tinggi sebelum disimpan, menjaga kuota Drive
                  tetap lega tanpa mengurangi satu bit pun kualitas data.
                </p>
              </div>

              <div id="enkripsi" className="pt-2">
                <p className="font-mono text-xs text-blue-600 dark:text-blue-400 mb-2">02 · Enkripsi AES-256-GCM</p>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-2">
                  Aman dari Akses Pihak Lain
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Di Google Drive hanya tersimpan kontainer biner terenkripsi. Tanpa kata sandi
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

              <div id="kontrol-akses" className="pt-2">
                <p className="font-mono text-xs text-blue-600 dark:text-blue-400 mb-2">04 · Kontrol Admin</p>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-2">
                  Sakelar ON/OFF Anggota
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Admin aplikasi dapat menambahkan email anggota serta mengaktifkan atau
                  menonaktifkan izin pakai aplikasi secara langsung.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#090D16] py-6">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>BrankasDrive — Penyimpanan Terenkripsi &amp; Terkompresi</span>
          <span>Akses Google Drive hanya digunakan atas izin pengguna</span>
        </div>
      </footer>

      <RegisterPricingModal
        open={registerOpen}
        onClose={() => {
          if (!isSigningIn) setRegisterOpen(false);
        }}
        isSigningIn={isSigningIn}
        authError={localError || authError}
        onProceedGoogleSignIn={async () => {
          const ok = await handleSubmit();
          if (ok) {
            setRegisterOpen(false);
          }
        }}
      />
    </div>
  );
};
