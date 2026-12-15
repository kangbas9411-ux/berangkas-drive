import React from 'react';
import {
  HardDrive,
  KeyRound,
  LayoutGrid,
  List,
  Lock,
  LogOut,
  Moon,
  QrCode,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { formatBytes } from '../lib/formatters';
import { DriveStorageQuota } from '../types/vault';
import { PWAInstallButton } from './PWAInstallButton';

interface ChatGPTSettingsPopupProps {
  open: boolean;
  userEmail: string;
  userName: string;
  isAdmin: boolean;
  memberCount: number;
  activeMemberCount: number;
  layoutMode: 'grid' | 'list';
  themeMode: 'dark' | 'light';
  passphraseUnlocked: boolean;
  driveConnected: boolean;
  driveQuota: DriveStorageQuota | null;
  onChangeLayout: (mode: 'grid' | 'list') => void;
  onChangeTheme: (mode: 'dark' | 'light') => void;
  onOpenMembersPanel: () => void;
  onOpenDisplaySettings?: () => void;
  onOpenSecurityPanel: () => void;
  onOpenQrisSupport?: () => void;
  onToggleLockVault: () => void;
  onRefreshDrive: () => void;
  onLogout: () => void;
  onClose: () => void;
}

export const ChatGPTSettingsPopup: React.FC<ChatGPTSettingsPopupProps> = ({
  open,
  userEmail,
  userName,
  isAdmin,
  memberCount,
  activeMemberCount,
  layoutMode,
  themeMode,
  passphraseUnlocked,
  driveConnected,
  driveQuota,
  onChangeLayout,
  onChangeTheme,
  onOpenMembersPanel,
  onOpenDisplaySettings,
  onOpenSecurityPanel,
  onOpenQrisSupport,
  onToggleLockVault,
  onRefreshDrive,
  onLogout,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-popup-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-sm max-h-[88dvh] flex flex-col vault-popup-green rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Profile / Header (ChatGPT style) */}
        <div className="px-4 py-3 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="settings-popup-title"
              className="font-display text-base font-bold text-slate-900"
            >
              Pengaturan
            </h2>
            <p className="text-xs text-emerald-950/80 truncate mt-0.5">
              {userName} · <span className="font-mono">{userEmail}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 sm:p-4 space-y-2 overflow-y-auto flex-1 text-sm">
          {/* Admin Role & Access Control */}
          <div className="p-3 rounded-xl bg-white/80 border border-emerald-500/35 space-y-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900">
                    {isAdmin ? 'Admin Aplikasi (Pemilik)' : 'Anggota Aktif'}
                  </p>
                  <p className="text-[11px] text-slate-600 truncate font-mono">
                    {userEmail}
                  </p>
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenMembersPanel();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg vault-btn-primary cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Users className="w-3.5 h-3.5" />
                  Anggota ({activeMemberCount}/{memberCount})
                </button>
              )}
            </div>

            {isAdmin && onOpenDisplaySettings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDisplaySettings();
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg vault-btn-secondary cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Edit Tampilan &amp; Tata Letak</span>
              </button>
            )}
          </div>

          {/* Layout Setting: Grid vs List */}
          <div className="px-3 py-2.5 rounded-xl bg-white/65 border border-emerald-500/25 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Tata Letak Kartu
              </p>
              <p className="text-[11px] text-slate-600">
                Menyamping atau menurun
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-white/85 border border-emerald-500/30 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => onChangeLayout('grid')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  layoutMode === 'grid'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Grid
              </button>
              <button
                type="button"
                onClick={() => onChangeLayout('list')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  layoutMode === 'list'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Bawah
              </button>
            </div>
          </div>

          {/* Theme Setting */}
          <div className="px-3 py-2.5 rounded-xl bg-white/65 border border-emerald-500/25 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Tema Tampilan
              </p>
              <p className="text-[11px] text-slate-600">
                Mode gelap atau terang
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-white/85 border border-emerald-500/30 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => onChangeTheme('dark')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  themeMode === 'dark'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Gelap
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('light')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  themeMode === 'light'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Terang
              </button>
            </div>
          </div>

          {/* Encryption Key Setting */}
          <div className="px-3 py-2.5 rounded-xl bg-white/65 border border-emerald-500/25 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <KeyRound className="w-4 h-4 text-emerald-800 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  Kunci Brankas (AES-256)
                </p>
                <p className="text-[11px] text-slate-600">
                  {passphraseUnlocked ? 'Terbuka di sesi ini' : 'Terkunci'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleLockVault();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg vault-btn-secondary cursor-pointer"
              >
                {passphraseUnlocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                {passphraseUnlocked ? 'Kunci' : 'Buka'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSecurityPanel();
                }}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg vault-btn-save cursor-pointer"
              >
                Kelola
              </button>
            </div>
          </div>

          {/* Google Drive Connection */}
          <div className="px-3 py-2.5 rounded-xl bg-white/65 border border-emerald-500/25 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <HardDrive className="w-4 h-4 text-emerald-800 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  Drive ({driveConnected ? 'Terhubung & Diingat' : 'Belum Terhubung'})
                </p>
                <p className="text-[11px] text-slate-600 font-mono truncate">
                  {driveQuota?.limit
                    ? `${formatBytes(driveQuota.usage ?? 0)} / ${formatBytes(driveQuota.limit)}`
                    : 'Folder: BrankasDrive Vault'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRefreshDrive}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg vault-btn-secondary cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {driveConnected ? 'Sesi' : 'Hubungkan'}
            </button>
          </div>

          {onOpenQrisSupport && (
            <div className="px-3 py-2.5 rounded-xl bg-white/65 border border-emerald-500/25 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <QrCode className="w-4 h-4 text-emerald-800 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    Dukungan QRIS
                  </p>
                  <p className="text-[11px] text-slate-600 truncate">
                    Seikhlasnya untuk BrankasDrive
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQrisSupport();
                }}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg vault-btn-save cursor-pointer shrink-0 whitespace-nowrap"
              >
                Lihat QRIS
              </button>
            </div>
          )}

          <PWAInstallButton variant="menu" />
        </div>

        {/* Footer Logout */}
        <div className="px-4 py-2.5 border-t vault-popup-green-bar flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-bold rounded-xl vault-btn-danger transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar Akun
          </button>
        </div>
      </div>
    </div>
  );
};
