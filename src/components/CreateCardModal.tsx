import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Briefcase,
  Code2,
  FileText,
  Folder,
  Heart,
  KeyRound,
  Shield,
  X,
} from 'lucide-react';
import {
  createVaultCardRecord,
  updateVaultCardRecord,
} from '../lib/vaultFirestore';
import {
  CardColorKey,
  CardIconKey,
  generateSafeId,
  VAULT_LIMITS,
  VaultCardRecord,
} from '../types/vault';

interface CreateCardModalProps {
  open: boolean;
  ownerUid: string;
  editingCard?: VaultCardRecord | null;
  onClose: () => void;
}

const ICON_OPTIONS: { id: CardIconKey; label: string; icon: React.ReactNode }[] = [
  { id: 'folder', label: 'Folder', icon: <Folder className="w-4 h-4" /> },
  { id: 'briefcase', label: 'Kerja', icon: <Briefcase className="w-4 h-4" /> },
  { id: 'shield', label: 'Rahasia', icon: <Shield className="w-4 h-4" /> },
  { id: 'key', label: 'Kunci', icon: <KeyRound className="w-4 h-4" /> },
  { id: 'code', label: 'Kode', icon: <Code2 className="w-4 h-4" /> },
  { id: 'bookmark', label: 'Tautan', icon: <Bookmark className="w-4 h-4" /> },
  { id: 'file', label: 'Berkas', icon: <FileText className="w-4 h-4" /> },
  { id: 'heart', label: 'Pribadi', icon: <Heart className="w-4 h-4" /> },
];

const COLOR_OPTIONS: { id: CardColorKey; label: string; dotClass: string }[] = [
  { id: 'blue', label: 'Biru', dotClass: 'bg-blue-500' },
  { id: 'emerald', label: 'Hijau', dotClass: 'bg-emerald-500' },
  { id: 'cyan', label: 'Sian', dotClass: 'bg-cyan-500' },
  { id: 'amber', label: 'Amber', dotClass: 'bg-amber-500' },
  { id: 'rose', label: 'Mawar', dotClass: 'bg-rose-500' },
  { id: 'slate', label: 'Netral', dotClass: 'bg-slate-400' },
];

export const CreateCardModal: React.FC<CreateCardModalProps> = ({
  open,
  ownerUid,
  editingCard,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState<CardIconKey>('folder');
  const [color, setColor] = useState<CardColorKey>('blue');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (editingCard) {
      setName(editingCard.name);
      setDescription(editingCard.description);
      setIcon(editingCard.icon);
      setColor(editingCard.color);
    } else {
      setName('');
      setDescription('');
      setIcon('folder');
      setColor('blue');
    }
    setError(null);
  }, [editingCard, open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Nama kartu wajib diisi.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingCard) {
        await updateVaultCardRecord(editingCard.cardId, name, description, icon, color);
      } else {
        const cardId = generateSafeId('card');
        await createVaultCardRecord(cardId, ownerUid, name, description, icon, color);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kartu.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-card-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-sm max-h-[88dvh] flex flex-col overflow-hidden vault-popup-green rounded-2xl shadow-2xl"
      >
        <div className="px-4 py-3 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="create-card-title"
              className="font-display text-base font-bold text-slate-900 truncate"
            >
              {editingCard ? 'Ubah Nama & Kartu' : 'Tambah Kartu Baru'}
            </h2>
            <p className="text-[11px] text-emerald-900/80 mt-0.5">
              Buat kategori brankas sesuai kebutuhan Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
          <div>
            <label
              htmlFor="card-name-input"
              className="block text-xs font-semibold text-slate-800 mb-1"
            >
              Nama Kartu
            </label>
            <input
              id="card-name-input"
              type="text"
              required
              maxLength={VAULT_LIMITS.maxCardNameLength}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Misal: Dokumen Pajak, Backup Proyek"
              className="w-full px-3 py-2 text-sm bg-white/95 border border-emerald-600/40 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor="card-desc-input"
              className="block text-xs font-semibold text-slate-800 mb-1"
            >
              Deskripsi Singkat (opsional)
            </label>
            <input
              id="card-desc-input"
              type="text"
              maxLength={VAULT_LIMITS.maxCardDescLength}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Keterangan isi kartu brankas..."
              className="w-full px-3 py-2 text-sm bg-white/95 border border-emerald-600/40 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-800 mb-1.5">
              Pilih Ikon Kartu
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {ICON_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIcon(opt.id)}
                  className={`flex flex-col items-center gap-1 py-2 px-1.5 rounded-xl border text-[11px] font-medium transition-colors cursor-pointer ${
                    icon === opt.id
                      ? 'border-emerald-700 bg-emerald-600 text-white'
                      : 'border-emerald-500/30 bg-white/80 text-slate-800 hover:bg-white'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-800 mb-1.5">
              Warna Aksen
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColor(c.id)}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    color === c.id
                      ? 'border-emerald-700 bg-white text-slate-900 shadow-xs'
                      : 'border-emerald-500/30 bg-white/75 text-slate-800 hover:bg-white'
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full ${c.dotClass}`} />
                  <span>{c.label}</span>
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-xs text-red-700 font-medium">{error}</p>}
        </div>

        <div className="px-4 py-3 border-t vault-popup-green-bar grid grid-cols-2 gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="w-full px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="w-full px-3 py-2 text-xs sm:text-sm font-bold rounded-xl vault-btn-save transition-colors cursor-pointer disabled:opacity-50"
          >
            {isSaving ? 'Menyimpan...' : editingCard ? 'Simpan Perubahan' : 'Simpan Kartu'}
          </button>
        </div>
      </form>
    </div>
  );
};
