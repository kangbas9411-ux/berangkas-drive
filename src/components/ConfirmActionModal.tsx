import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  isBusy?: boolean;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Batal',
  isBusy = false,
  tone = 'danger',
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-sm max-h-[88dvh] flex flex-col overflow-hidden vault-popup-green rounded-2xl shadow-2xl">
        <div className="px-4 py-3 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                tone === 'danger'
                  ? 'bg-red-50 text-red-600 border border-red-300'
                  : 'bg-white/85 text-emerald-700 border border-emerald-500/50'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h2 id="confirm-modal-title" className="text-base font-bold text-slate-900 truncate">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            aria-label="Tutup dialog"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1">
          <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">{description}</p>
        </div>

        <div className="px-4 py-3 border-t vault-popup-green-bar grid grid-cols-2 gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            className="w-full px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary transition-colors cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isBusy}
            className={`w-full px-3 py-2 text-xs sm:text-sm font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-50 ${
              tone === 'danger' ? 'vault-btn-danger' : 'vault-btn-save'
            }`}
          >
            {isBusy ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
