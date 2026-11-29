import React, { useState } from 'react';
import { ShieldOff, LogOut, Clock, UserPlus } from 'lucide-react';
import { OWNER_EMAIL } from '../types/vault';
import { RegisterPricingModal, REGISTRATION_PRICE_LABEL } from './RegisterPricingModal';

interface PendingAccessViewProps {
  userEmail: string;
  displayName: string;
  onLogout: () => void;
}

export const PendingAccessView: React.FC<PendingAccessViewProps> = ({
  userEmail,
  displayName,
  onLogout,
}) => {
  const [registerOpen, setRegisterOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090D16] flex flex-col">
      <header className="vault-topbar-glass sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-white font-display whitespace-nowrap shrink-0">
            BrankasDrive
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-bold rounded-xl vault-btn-save transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>Daftar</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-white bg-white/15 border border-white/35 rounded-xl hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 shadow-xl space-y-5">
          <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center text-amber-700 dark:text-amber-400">
            <ShieldOff className="w-5 h-5" />
          </div>

          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 mb-2">
              Akun Belum Aktif · Perlu Pendaftaran
            </h1>

            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Halo <span className="font-medium text-slate-900 dark:text-slate-100">{displayName}</span>, akun Anda (
              <span className="font-mono text-xs text-slate-800 dark:text-slate-200">{userEmail}</span>) telah tercatat,
              namun akses aplikasi masih dalam status <span className="font-semibold">OFF</span> sebelum pendaftaran
              diselesaikan.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                Biaya Pendaftaran Akses Penuh
              </p>
              <p className="font-display text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {REGISTRATION_PRICE_LABEL}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold rounded-xl vault-btn-save cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>Daftar · {REGISTRATION_PRICE_LABEL}</span>
            </button>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400 mt-0.5 shrink-0" />
              <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                <p className="font-medium text-slate-800 dark:text-slate-200 mb-1">
                  Menunggu Konfirmasi &amp; Aktivasi Admin
                </p>
                <p>
                  Tekan tombol <span className="font-semibold">Daftar</span> di atas untuk melihat rincian
                  pembayaran {REGISTRATION_PRICE_LABEL}, lalu hubungi admin ({OWNER_EMAIL}) agar sakelar akses
                  diubah ke <span className="font-semibold text-emerald-600 dark:text-emerald-400">ON</span>. Halaman
                  ini akan terbuka otomatis begitu diaktifkan.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            <span>Status: Nonaktif (OFF)</span>
            <button
              type="button"
              onClick={onLogout}
              className="font-medium text-slate-700 dark:text-slate-200 hover:underline underline-offset-4 cursor-pointer"
            >
              Ganti Akun Google
            </button>
          </div>
        </div>
      </main>

      <RegisterPricingModal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        registeredEmail={userEmail}
      />
    </div>
  );
};
