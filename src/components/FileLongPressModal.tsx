import React from 'react';
import { Copy, Download, Lock, Share2, Trash2, X } from 'lucide-react';
import { formatBytes } from '../lib/formatters';
import { VaultFileRecord } from '../types/vault';

interface FileLongPressModalProps {
  file: VaultFileRecord | null;
  busyAction: 'download' | 'copy' | 'share' | null;
  onDownload: (file: VaultFileRecord) => void;
  onCopy: (file: VaultFileRecord) => void;
  onShare: (file: VaultFileRecord) => void;
  onDelete: (file: VaultFileRecord) => void;
  onClose: () => void;
}

export const FileLongPressModal: React.FC<FileLongPressModalProps> = ({
  file,
  busyAction,
  onDownload,
  onCopy,
  onShare,
  onDelete,
  onClose,
}) => {
  if (!file) return null;

  const isBusy = busyAction !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-emerald-950/55 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="file-action-popup-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-xs vault-popup-green rounded-2xl shadow-2xl overflow-hidden max-h-[88dvh] flex flex-col"
      >
        <div className="px-4 py-3.5 border-b vault-popup-green-bar flex items-start justify-between gap-2.5 shrink-0">
          <div className="min-w-0">
            <h2
              id="file-action-popup-title"
              className="font-display text-sm font-bold text-slate-900 truncate"
            >
              {file.originalName}
            </h2>
            <p className="text-[11px] font-mono text-emerald-950/80 mt-0.5 flex items-center gap-1.5 tabular-nums">
              <Lock className="w-3 h-3 text-emerald-700 shrink-0" />
              <span>{formatBytes(file.originalSize)}</span>
              <span aria-hidden="true">·</span>
              <span>{file.encryptionAlgo}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu aksi file"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 space-y-2 overflow-y-auto flex-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onDownload(file)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl vault-btn-primary text-sm font-semibold shadow-[0_4px_0_#1E40AF] active:translate-y-0.5 transition-all cursor-pointer disabled:opacity-60"
          >
            <span className="flex items-center gap-2.5">
              <Download className="w-4 h-4" />
              <span>{busyAction === 'download' ? 'Mengunduh...' : 'Unduh'}</span>
            </span>
            <span className="text-[11px] font-normal text-blue-100">Dekripsi</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onCopy(file)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl vault-btn-secondary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <span className="flex items-center gap-2.5">
              <Copy className="w-4 h-4 text-emerald-700" />
              <span>{busyAction === 'copy' ? 'Menyalin...' : 'Salin'}</span>
            </span>
            <span className="text-[11px] font-normal text-slate-500">Clipboard</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onShare(file)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl vault-btn-secondary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <span className="flex items-center gap-2.5">
              <Share2 className="w-4 h-4 text-cyan-700" />
              <span>{busyAction === 'share' ? 'Menyiapkan...' : 'Bagikan'}</span>
            </span>
            <span className="text-[11px] font-normal text-slate-500">Kirim file</span>
          </button>

          <div className="pt-1 border-t border-emerald-500/30">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                onClose();
                onDelete(file);
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl vault-btn-danger text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              <span className="flex items-center gap-2.5">
                <Trash2 className="w-4 h-4" />
                <span>Hapus</span>
              </span>
              <span className="text-[11px] font-normal text-red-100">Permanen</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
