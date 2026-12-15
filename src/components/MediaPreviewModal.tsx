import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Image as ImageIcon,
  Info,
  Loader2,
  Lock,
  Trash2,
  X,
} from 'lucide-react';
import { toBlobPart } from '../lib/cryptoVault';
import { formatBytes, formatTimestampID } from '../lib/formatters';
import {
  generateEncryptedMediaThumbnail,
  isVideoVaultFile,
} from '../lib/mediaThumbnail';
import { saveVaultFileThumb } from '../lib/vaultFirestore';
import { VaultFileRecord } from '../types/vault';

interface MediaPreviewModalProps {
  file: VaultFileRecord | null;
  mediaList: VaultFileRecord[];
  passphrase: string | null;
  decryptAndVerifyBytes: (file: VaultFileRecord) => Promise<Uint8Array>;
  onSelectFile: (file: VaultFileRecord) => void;
  onDownload: (file: VaultFileRecord) => void;
  onOpenDetails: (file: VaultFileRecord) => void;
  onRequestDelete: (file: VaultFileRecord) => void;
  onClose: () => void;
}

export const MediaPreviewModal: React.FC<MediaPreviewModalProps> = ({
  file,
  mediaList,
  passphrase,
  decryptAndVerifyBytes,
  onSelectFile,
  onDownload,
  onOpenDetails,
  onRequestDelete,
  onClose,
}) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let localUrl: string | null = null;

    setObjectUrl(null);
    setError(null);

    if (!file) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    void decryptAndVerifyBytes(file)
      .then(async (bytes) => {
        if (!active) return;
        const fallbackType = isVideoVaultFile(file) ? 'video/mp4' : 'image/jpeg';
        const blob = new Blob([toBlobPart(bytes)], {
          type: file.mimeType || fallbackType,
        });
        localUrl = URL.createObjectURL(blob);
        setObjectUrl(localUrl);
        setLoading(false);

        // One-time backfill for previously uploaded photos/videos without an encrypted thumbnail
        if (!file.encryptedThumb && passphrase) {
          const encryptedThumb = await generateEncryptedMediaThumbnail(
            blob,
            file.mimeType || fallbackType,
            file.originalName,
            passphrase
          );
          if (encryptedThumb && active) {
            void saveVaultFileThumb(file.fileId, encryptedThumb).catch(() => {
              // Non-fatal if rule/network rejects duplicate backfill
            });
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoading(false);
        setError(
          err instanceof Error
            ? err.message
            : 'Gagal mendekripsi file media dari brankas.'
        );
      });

    return () => {
      active = false;
      if (localUrl) {
        URL.revokeObjectURL(localUrl);
      }
    };
    // Intentionally depend on file.fileId & passphrase so thumbnail backfill updates don't re-decrypt the whole video
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file?.fileId, passphrase]);

  const currentIdx = file ? mediaList.findIndex((m) => m.fileId === file.fileId) : -1;
  const prevFile = currentIdx > 0 ? mediaList[currentIdx - 1] : null;
  const nextFile =
    currentIdx >= 0 && currentIdx < mediaList.length - 1 ? mediaList[currentIdx + 1] : null;

  useEffect(() => {
    if (!file || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && prevFile) {
        onSelectFile(prevFile);
      } else if (e.key === 'ArrowRight' && nextFile) {
        onSelectFile(nextFile);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [file, nextFile, onClose, onSelectFile, prevFile]);

  if (!file) return null;

  const isVideo = isVideoVaultFile(file);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 backdrop-blur-sm text-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="media-preview-title"
      onClick={onClose}
    >
      {/* Top Gallery Bar */}
      <div
        className="px-3 sm:px-5 py-3 border-b border-white/10 bg-black/40 flex items-center justify-between gap-3 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup galeri"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/35 flex items-center justify-center text-emerald-300 shrink-0">
            {isVideo ? <Film className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="media-preview-title"
              className="text-xs sm:text-sm font-bold text-white truncate"
            >
              {file.originalName}
            </h2>
            <p className="text-[11px] text-slate-300 font-mono tabular-nums truncate">
              {formatBytes(file.originalSize)} · {formatTimestampID(file.createdAt)}
              {currentIdx >= 0 && mediaList.length > 1
                ? ` · ${currentIdx + 1}/${mediaList.length}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenDetails(file)}
            title="Detail file"
            className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
          >
            <Info className="w-4 h-4" />
            <span className="hidden sm:inline">Detail</span>
          </button>
          <button
            type="button"
            onClick={() => onDownload(file)}
            title="Unduh file asli"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">Unduh</span>
          </button>
          <button
            type="button"
            onClick={() => onRequestDelete(file)}
            title="Hapus item"
            aria-label={`Hapus ${file.originalName}`}
            className="p-2 rounded-xl bg-rose-500/20 hover:bg-rose-600 text-rose-200 hover:text-white transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center Stage */}
      <div
        className="relative flex-1 min-h-0 flex items-center justify-center p-3 sm:p-6 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {prevFile && (
          <button
            type="button"
            onClick={() => onSelectFile(prevFile)}
            aria-label="Sebelumnya"
            className="absolute left-2 sm:left-4 z-10 p-2.5 rounded-full bg-black/60 hover:bg-black/85 border border-white/20 text-white shadow-lg cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {loading ? (
          <div className="flex flex-col items-center gap-3 text-center max-w-xs">
            <Loader2 className="w-9 h-9 text-emerald-400 animate-spin" />
            <p className="text-sm font-semibold text-white">
              Mendekripsi {isVideo ? 'video' : 'foto'}...
            </p>
            <p className="text-xs text-slate-300 leading-relaxed">
              Kontainer AES-256-GCM sedang diverifikasi keasliannya secara lokal.
            </p>
          </div>
        ) : error ? (
          <div className="p-5 rounded-2xl bg-rose-950/80 border border-rose-400/40 max-w-sm text-center space-y-2">
            <Lock className="w-7 h-7 text-rose-300 mx-auto" />
            <p className="text-sm font-bold text-white">Gagal Membuka Media</p>
            <p className="text-xs text-rose-100 leading-relaxed">{error}</p>
          </div>
        ) : objectUrl ? (
          isVideo ? (
            <video
              key={file.fileId}
              src={objectUrl}
              controls
              autoPlay
              playsInline
              className="max-h-[78dvh] max-w-full rounded-xl bg-black shadow-2xl border border-white/10"
            />
          ) : (
            <img
              key={file.fileId}
              src={objectUrl}
              alt={file.originalName}
              className="max-h-[78dvh] max-w-full object-contain rounded-xl shadow-2xl select-none"
            />
          )
        ) : null}

        {nextFile && (
          <button
            type="button"
            onClick={() => onSelectFile(nextFile)}
            aria-label="Berikutnya"
            className="absolute right-2 sm:right-4 z-10 p-2.5 rounded-full bg-black/60 hover:bg-black/85 border border-white/20 text-white shadow-lg cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom Encryption Verification Badge */}
      <div
        className="px-4 py-2 border-t border-white/10 bg-black/40 flex items-center justify-center gap-2 text-[11px] text-slate-300 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="truncate">
          Terenkripsi {file.encryptionAlgo} · SHA-256 terverifikasi ·{' '}
          {file.storageProvider === 'firestore'
            ? 'Brankas Cloud'
            : file.storageProvider === 'both'
            ? 'Brankas Cloud + Google Drive'
            : 'Google Drive'}
        </span>
      </div>
    </div>
  );
};
