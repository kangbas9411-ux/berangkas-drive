import React, { useState } from 'react';
import { Download, Lock, Save, Trash2, X, ShieldCheck } from 'lucide-react';
import {
  calcSavingsPercent,
  formatBytes,
  formatTimestampID,
  getCategoryLabel,
} from '../lib/formatters';
import { updateVaultFileMeta } from '../lib/vaultFirestore';
import {
  BUILT_IN_CARDS,
  FileCategory,
  VAULT_LIMITS,
  VaultCardRecord,
  VaultFileRecord,
} from '../types/vault';

interface FileDetailsDrawerProps {
  file: VaultFileRecord | null;
  customCards: VaultCardRecord[];
  onClose: () => void;
  onDownload: (file: VaultFileRecord) => void;
  onRequestDelete: (file: VaultFileRecord) => void;
}

export const FileDetailsDrawer: React.FC<FileDetailsDrawerProps> = ({
  file,
  customCards,
  onClose,
  onDownload,
  onRequestDelete,
}) => {
  const [name, setName] = useState(file?.originalName ?? '');
  const [category, setCategory] = useState<FileCategory>(file?.category ?? 'lainnya');
  const [cardId, setCardId] = useState(file?.cardId ?? 'data_pribadi');
  const [isSaving, setIsSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  React.useEffect(() => {
    if (file) {
      setName(file.originalName);
      setCategory(file.category);
      setCardId(file.cardId || 'data_pribadi');
      setSaveFeedback(null);
    }
  }, [file]);

  React.useEffect(() => {
    if (!saveFeedback) return;
    const timer = window.setTimeout(() => setSaveFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [saveFeedback]);

  if (!file) return null;

  const savings = calcSavingsPercent(file.originalSize, file.encryptedSize);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSaving(true);
    setSaveFeedback(null);
    try {
      await updateVaultFileMeta(file.fileId, name, category, cardId);
      setSaveFeedback('Metadata file diperbarui.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-emerald-950/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-[100vw] sm:max-w-sm vault-popup-green h-dvh border-l-2 border-emerald-500/75 shadow-2xl flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 py-3.5 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
            Detail Kriptografi Item
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex-1 overflow-y-auto space-y-5">
          <form onSubmit={handleSave} className="space-y-3.5">
            <div>
              <label htmlFor="edit-file-name" className="block text-xs font-semibold text-slate-800 mb-1">
                Nama File Asli (Saat Diunduh)
              </label>
              <input
                id="edit-file-name"
                type="text"
                required
                maxLength={VAULT_LIMITS.maxFileNameLength}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white/95 border border-emerald-600/40 text-slate-900 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="edit-file-card" className="block text-xs font-semibold text-slate-800 mb-1">
                  Kartu Menu
                </label>
                <select
                  id="edit-file-card"
                  value={cardId}
                  onChange={(e) => setCardId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs sm:text-sm bg-white/95 border border-emerald-600/40 text-slate-900 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {BUILT_IN_CARDS.map((c) => (
                    <option key={c.cardId} value={c.cardId}>
                      {c.name}
                    </option>
                  ))}
                  {customCards.map((c) => (
                    <option key={c.cardId} value={c.cardId}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="edit-file-cat" className="block text-xs font-semibold text-slate-800 mb-1">
                  Kategori
                </label>
                <select
                  id="edit-file-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as FileCategory)}
                  className="w-full px-2.5 py-2 text-xs sm:text-sm bg-white/95 border border-emerald-600/40 text-slate-900 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {(['dokumen', 'gambar', 'arsip', 'media', 'lainnya'] as FileCategory[]).map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {getCategoryLabel(cat)}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl vault-btn-save cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
              {saveFeedback && (
                <span className="text-[11px] font-semibold text-emerald-800">{saveFeedback}</span>
              )}
            </div>
          </form>

          <div className="border-t border-emerald-500/35 pt-4 space-y-2.5 text-xs">
            <h3 className="font-semibold text-slate-900 text-sm">
              Parameter Kompresi &amp; Enkripsi
            </h3>

            <dl className="space-y-2">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-700">Ukuran Asli</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {formatBytes(file.originalSize)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-700">Setelah Kompresi ({file.compressionAlgo})</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {formatBytes(file.compressedSize)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-700">Kontainer di Google Drive</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {formatBytes(file.encryptedSize)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-700">Efisiensi Ruang</dt>
                <dd className="font-mono tabular-nums text-emerald-800 font-semibold">
                  {savings > 0 ? `Hemat ${savings}%` : 'Optimal (tanpa ekspansi)'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-700">Algoritma Enkripsi</dt>
                <dd className="font-mono text-slate-900 inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-blue-700" />
                  {file.encryptionAlgo}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-700">Tipe MIME Asli</dt>
                <dd className="font-mono text-slate-800 truncate max-w-[180px]">
                  {file.mimeType}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-700">Diunggah Pada</dt>
                <dd className="font-mono tabular-nums text-slate-800">
                  {formatTimestampID(file.createdAt)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="border-t border-emerald-500/35 pt-4 space-y-3 text-xs">
            <div>
              <p className="text-slate-700 mb-1 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                Checksum SHA-256 Asli
              </p>
              <p className="font-mono text-[11px] bg-white/85 border border-emerald-500/35 rounded-xl p-2.5 break-all text-slate-800">
                {file.sha256}
              </p>
            </div>

            <div>
              <p className="text-slate-700 mb-1">Lokasi Penyimpanan Terenkripsi</p>
              <p className="font-mono text-[11px] bg-white/85 border border-emerald-500/35 rounded-xl p-2.5 break-all text-slate-800">
                {file.storageProvider === 'firestore' || file.driveFileId === 'firestore_inline'
                  ? `Brankas Cloud (Firestore) · ${file.driveFileName}`
                  : file.storageProvider === 'both'
                  ? `Brankas Cloud + Google Drive · ${file.driveFileName} (ID: ${file.driveFileId})`
                  : `Google Drive · ${file.driveFileName} (ID: ${file.driveFileId})`}
              </p>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t vault-popup-green-bar flex items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onRequestDelete(file)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl vault-btn-danger cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Hapus
          </button>

          <button
            type="button"
            onClick={() => onDownload(file)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl vault-btn-primary cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Dekripsi &amp; Unduh
          </button>
        </div>
      </div>
    </div>
  );
};
