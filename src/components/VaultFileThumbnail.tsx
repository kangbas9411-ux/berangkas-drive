import React, { useEffect, useState } from 'react';
import {
  FileArchive,
  FileCode2,
  FileLock2,
  FileText,
  Film,
  Image as ImageIcon,
  Lock,
  Play,
  Globe,
} from 'lucide-react';
import {
  decryptThumbnailUrl,
  isPhotoVaultFile,
  isVideoVaultFile,
} from '../lib/mediaThumbnail';
import { VaultFileRecord } from '../types/vault';
import { FileExplorer3DTileIcon } from './Card3DArt';

interface VaultFileThumbnailProps {
  file: VaultFileRecord;
  passphrase: string | null;
  variant?: 'gallery' | 'compact';
  className?: string;
}

export const VaultFileThumbnail: React.FC<VaultFileThumbnailProps> = ({
  file,
  passphrase,
  variant = 'gallery',
  className = '',
}) => {
  const isPhoto = isPhotoVaultFile(file);
  const isVideo = isVideoVaultFile(file);
  const encryptedThumb = file.encryptedThumb;
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setImgFailed(false);

    if (!encryptedThumb || !passphrase || (!isPhoto && !isVideo)) {
      setThumbUrl(null);
      return () => {
        active = false;
      };
    }

    void decryptThumbnailUrl(file.fileId, encryptedThumb, passphrase).then((url) => {
      if (active) {
        setThumbUrl(url);
      }
    });

    return () => {
      active = false;
    };
  }, [file.fileId, encryptedThumb, passphrase, isPhoto, isVideo]);

  if (variant === 'compact') {
    if (thumbUrl && !imgFailed) {
      return (
        <div
          className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden bg-slate-900 border border-slate-200 dark:border-slate-700 shrink-0 ${className}`}
        >
          <img
            src={thumbUrl}
            alt={file.originalName}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
          {isVideo && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/25">
              <span className="w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center shadow-xs">
                <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
              </span>
            </span>
          )}
        </div>
      );
    }

    const fallbackIcon =
      file.entryKind === 'url' ? (
        <Globe className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
      ) : file.entryKind === 'html' || file.mimeType === 'text/html' ? (
        <FileCode2 className="w-5 h-5 text-amber-600 dark:text-amber-400" />
      ) : file.entryKind === 'note' ? (
        <FileLock2 className="w-5 h-5 text-rose-600 dark:text-rose-400" />
      ) : isPhoto ? (
        <ImageIcon className="w-5 h-5 text-blue-600 dark:text-blue-400" />
      ) : isVideo ? (
        <Film className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
      ) : file.category === 'arsip' ? (
        <FileArchive className="w-5 h-5 text-amber-600 dark:text-amber-400" />
      ) : (
        <FileText className="w-5 h-5 text-slate-500 dark:text-slate-400" />
      );

    return (
      <div
        className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 ${className}`}
      >
        {fallbackIcon}
        {(isPhoto || isVideo) && !passphrase && encryptedThumb && (
          <span
            title="Buka kunci brankas untuk melihat gambar"
            className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-slate-900 text-amber-300 border border-white flex items-center justify-center"
          >
            <Lock className="w-2.5 h-2.5" />
          </span>
        )}
      </div>
    );
  }

  // Gallery / Tile mode
  if (thumbUrl && !imgFailed) {
    return (
      <div className={`relative w-full h-full overflow-hidden bg-slate-900 ${className}`}>
        <img
          src={thumbUrl}
          alt={file.originalName}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
        />
        {isVideo && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/15 group-hover:bg-black/25 transition-colors">
            <span className="w-10 h-10 rounded-full bg-black/70 backdrop-blur-xs border border-white/35 text-white flex items-center justify-center shadow-lg">
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full flex flex-col items-center justify-center ${className}`}>
      <FileExplorer3DTileIcon file={file} />
      {(isPhoto || isVideo) && !passphrase && (
        <span className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900/75 text-amber-200 text-[9px] font-semibold">
          <Lock className="w-2.5 h-2.5" />
          <span>Terkunci</span>
        </span>
      )}
      {(isPhoto || isVideo) && passphrase && !encryptedThumb && (
        <span className="mt-1.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
          Ketuk untuk lihat &amp; buat pratinjau
        </span>
      )}
    </div>
  );
};
