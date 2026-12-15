import React, { useRef } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Cloud,
  Download,
  Eye,
  FolderLock,
  Info,
  LayoutGrid,
  List,
  Lock,
  MoreVertical,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  calcSavingsPercent,
  formatBytes,
  formatTimestampID,
} from '../lib/formatters';
import { isVideoVaultFile } from '../lib/mediaThumbnail';
import {
  FileCategory,
  VaultFileRecord,
  VaultMenuCardDef,
} from '../types/vault';
import {
  Card3DIcon,
  SOLID_CARD_THEMES,
} from './Card3DArt';
import { VaultFileThumbnail } from './VaultFileThumbnail';

interface CardFolderWorkspaceProps {
  activeCard: VaultMenuCardDef;
  files: VaultFileRecord[];
  filesLoading: boolean;
  passphrase: string | null;
  folderViewMode: 'grid' | 'list';
  onChangeFolderViewMode: (mode: 'grid' | 'list') => void;
  categoryFilter: 'semua' | FileCategory;
  onChangeCategoryFilter: (cat: 'semua' | FileCategory) => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  downloadingId: string | null;
  onBack: () => void;
  onOpenQuickEntry: () => void;
  onOpenUpload: () => void;
  onOpenDetails: (file: VaultFileRecord) => void;
  onOpenTextViewer: (file: VaultFileRecord) => void;
  onOpenMediaPreview: (file: VaultFileRecord) => void;
  onDownload: (file: VaultFileRecord) => void;
  onDelete: (file: VaultFileRecord) => void;
  onLongPressFile: (file: VaultFileRecord) => void;
  isTextPreviewable: (file: VaultFileRecord) => boolean;
  isMediaPreviewable: (file: VaultFileRecord) => boolean;
}

export const CardFolderWorkspace: React.FC<CardFolderWorkspaceProps> = ({
  activeCard,
  files,
  filesLoading,
  passphrase,
  folderViewMode,
  onChangeFolderViewMode,
  categoryFilter,
  onChangeCategoryFilter,
  searchQuery,
  onChangeSearchQuery,
  downloadingId,
  onBack,
  onOpenQuickEntry,
  onOpenUpload,
  onOpenDetails,
  onOpenTextViewer,
  onOpenMediaPreview,
  onDownload,
  onDelete,
  onLongPressFile,
  isTextPreviewable,
  isMediaPreviewable,
}) => {
  const theme = SOLID_CARD_THEMES[activeCard.color];
  const pressTimerRef = useRef<number | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  const totalBytes = files.reduce((acc, f) => acc + (f.encryptedSize || 0), 0);
  const supportsQuickEntry =
    activeCard.cardId === 'url' ||
    activeCard.cardId === 'html' ||
    activeCard.cardId === 'data_pribadi' ||
    !activeCard.isBuiltIn;

  const isGalleryFolder =
    activeCard.cardId === 'foto' ||
    activeCard.cardId === 'video' ||
    (files.length > 0 && files.every((f) => isMediaPreviewable(f)));

  const clearPressTimer = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    startPointRef.current = null;
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLElement>,
    file: VaultFileRecord
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    longPressTriggeredRef.current = false;
    startPointRef.current = { x: e.clientX, y: e.clientY };
    clearPressTimer();
    startPointRef.current = { x: e.clientX, y: e.clientY };
    pressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      onLongPressFile(file);
      pressTimerRef.current = null;
    }, 450);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!startPointRef.current) return;
    const dx = Math.abs(e.clientX - startPointRef.current.x);
    const dy = Math.abs(e.clientY - startPointRef.current.y);
    if (dx > 8 || dy > 8) {
      clearPressTimer();
    }
  };

  const handleTileClick = (file: VaultFileRecord) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (isTextPreviewable(file)) {
      onOpenTextViewer(file);
    } else if (isMediaPreviewable(file)) {
      onOpenMediaPreview(file);
    } else {
      onOpenDetails(file);
    }
  };

  return (
    <section className="space-y-4 min-w-0 w-full">
      {/* Solid 3D Explorer Header + Top Grid Toggle inside every opened card */}
      <div
        className={`vault-3d-preserve rounded-2xl p-3.5 sm:p-5 text-white ${theme.bg} ${theme.innerBorder} ${theme.baseShadow} flex flex-col gap-3.5 sm:gap-4 min-w-0`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4 min-w-0">
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Kembali ke semua kartu"
              className="p-2 sm:p-2.5 rounded-xl bg-black/25 hover:bg-black/35 border border-white/20 text-white transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <Card3DIcon
              cardId={activeCard.cardId}
              icon={activeCard.icon}
              color={activeCard.color}
              size="sm"
            />

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs text-white/80 font-medium min-w-0">
                <button
                  type="button"
                  onClick={onBack}
                  className="hover:text-white underline-offset-2 hover:underline cursor-pointer shrink-0"
                >
                  BrankasDrive
                </button>
                <ChevronRight className="w-3.5 h-3.5 opacity-70 shrink-0" />
                <span className="truncate text-white font-semibold">{activeCard.name}</span>
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5">
                <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                  Ruang {activeCard.name}
                </h1>
                <span className="font-mono text-[11px] sm:text-xs text-white/85 tabular-nums">
                  {files.length} file · {formatBytes(totalBytes)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Tampilan folder"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/25 border border-white/20"
            >
              <button
                type="button"
                onClick={() => onChangeFolderViewMode('grid')}
                title="Tampilan Galeri / Grid"
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  folderViewMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-white/85 hover:text-white hover:bg-white/10'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>{isGalleryFolder ? 'Galeri' : 'Grid'}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeFolderViewMode('list')}
                title="Tampilan Daftar Detail"
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  folderViewMode === 'list'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-white/85 hover:text-white hover:bg-white/10'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Daftar</span>
              </button>
            </div>

            {supportsQuickEntry && (
              <button
                type="button"
                onClick={onOpenQuickEntry}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-black/25 hover:bg-black/35 border border-white/25 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {activeCard.cardId === 'url'
                    ? 'Simpan URL'
                    : activeCard.cardId === 'html'
                    ? 'Simpan Kode HTML'
                    : 'Simpan Catatan'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-900 bg-white hover:bg-slate-100 rounded-xl shadow-[0_3px_0_rgba(0,0,0,0.22)] active:translate-y-0.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah ke {activeCard.name}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Filter & Search Strip */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm min-w-0">
        <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900/60">
          <div className="flex items-center gap-1 p-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto max-w-full">
            {(
              [
                { id: 'semua', label: 'Semua' },
                { id: 'dokumen', label: 'Dokumen' },
                { id: 'gambar', label: 'Gambar' },
                { id: 'arsip', label: 'Arsip' },
                { id: 'media', label: 'Media' },
                { id: 'lainnya', label: 'Lainnya' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeCategoryFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  categoryFilter === tab.id
                    ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto">
            <span className="hidden xl:inline text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Ketuk foto/video untuk lihat langsung · Tahan untuk menu aksi
            </span>
            <div className="relative flex-1 md:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onChangeSearchQuery(e.target.value)}
                placeholder={`Cari di ${activeCard.name}...`}
                className="w-full pl-9 pr-3.5 py-2 text-sm bg-white dark:bg-[#0E1420] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>

        {/* Folder Content Area */}
        {filesLoading ? (
          <div className="p-4 sm:p-6 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2 sm:gap-4">
            {[1, 2, 3, 4, 5, 6].map((item) => (
              <div
                key={item}
                className="aspect-square rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : files.length === 0 ? (
          <div className="py-14 px-6 text-center max-w-md mx-auto">
            <div className="mx-auto mb-4 flex justify-center">
              <Card3DIcon
                cardId={activeCard.cardId}
                icon={activeCard.icon}
                color={activeCard.color}
                size="md"
              />
            </div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white mb-1">
              Folder {activeCard.name} Masih Kosong
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 leading-relaxed">
              Unggah file atau simpan catatan/URL/HTML ke ruang {activeCard.name}. Catatan dan file kecil otomatis tersimpan di Brankas Cloud, sementara file besar masuk ke Google Drive Anda dalam bentuk terenkripsi AES-256-GCM.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {supportsQuickEntry && (
                <button
                  type="button"
                  onClick={onOpenQuickEntry}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Data Terenkripsi
                </button>
              )}
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl vault-btn-save cursor-pointer shadow-[0_4px_0_#064E3B] active:translate-y-0.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Unggah File
              </button>
            </div>
          </div>
        ) : folderViewMode === 'grid' ? (
          /* Phone Gallery & Explorer Grid Tiles */
          <div className={isGalleryFolder ? 'p-2.5 sm:p-4 vault-3d-preserve' : 'p-4 sm:p-5 vault-3d-preserve'}>
            <div
              className={
                isGalleryFolder
                  ? 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-1.5 sm:gap-3'
                  : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5 sm:gap-4'
              }
            >
              {files.map((file) => {
                const savings = calcSavingsPercent(file.originalSize, file.encryptedSize);
                const isBusy = downloadingId === file.fileId;
                const isMedia = isMediaPreviewable(file);
                const hasVisibleThumb = isMedia && Boolean(file.encryptedThumb && passphrase);
                const isVideo = isVideoVaultFile(file);

                if (isMedia && isGalleryFolder) {
                  // True Phone-Gallery Square Tile
                  return (
                    <div
                      key={file.fileId}
                      role="button"
                      tabIndex={0}
                      onPointerDown={(e) => handlePointerDown(e, file)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={clearPressTimer}
                      onPointerCancel={clearPressTimer}
                      onPointerLeave={clearPressTimer}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        clearPressTimer();
                        onLongPressFile(file);
                      }}
                      onClick={() => handleTileClick(file)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleTileClick(file);
                        }
                      }}
                      className="group relative aspect-square select-none rounded-xl sm:rounded-2xl overflow-hidden bg-slate-100 dark:bg-[#0D131F] border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-400 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-xs"
                    >
                      <VaultFileThumbnail
                        file={file}
                        passphrase={passphrase}
                        variant="gallery"
                      />

                      {/* Subtle top-left Video / Cloud tag */}
                      {isVideo && hasVisibleThumb && (
                        <span className="pointer-events-none absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white font-mono text-[9px] font-bold tracking-wide">
                          VIDEO
                        </span>
                      )}

                      {/* Top-right quick menu button */}
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onLongPressFile(file);
                        }}
                        aria-label={`Menu aksi untuk ${file.originalName}`}
                        title="Unduh, Salin, Bagikan, atau Hapus"
                        className="absolute top-1.5 right-1.5 p-1 sm:p-1.5 rounded-lg bg-black/55 hover:bg-blue-600 text-white backdrop-blur-xs transition-colors cursor-pointer z-10"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>

                      {/* Bottom dark gradient caption bar */}
                      <div
                        className={`absolute inset-x-0 bottom-0 px-2 pb-1.5 pt-5 bg-gradient-to-t ${
                          hasVisibleThumb
                            ? 'from-black/85 via-black/45 to-transparent text-white'
                            : 'from-slate-900/85 via-slate-900/40 to-transparent text-white'
                        } flex items-end justify-between gap-1`}
                      >
                        <div className="min-w-0 flex-1">
                          <p
                            title={file.originalName}
                            className="text-[10px] sm:text-[11px] font-semibold leading-tight truncate"
                          >
                            {file.originalName}
                          </p>
                          <p className="text-[9px] font-mono text-white/80 tabular-nums truncate">
                            {formatBytes(file.originalSize)}
                          </p>
                        </div>

                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDownload(file);
                          }}
                          disabled={isBusy}
                          aria-label={`Unduh ${file.originalName}`}
                          title="Unduh file asli"
                          className="p-1 sm:p-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-3 h-3" />
                        </button>
                      </div>

                      {isBusy && (
                        <span className="absolute inset-0 bg-slate-950/70 text-white text-[11px] font-semibold flex items-center justify-center z-20">
                          Memproses...
                        </span>
                      )}
                    </div>
                  );
                }

                // Standard card tile (Documents, URL, HTML, Notes, or media mixed inside custom folders)
                return (
                  <div
                    key={file.fileId}
                    role="button"
                    tabIndex={0}
                    onPointerDown={(e) => handlePointerDown(e, file)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={clearPressTimer}
                    onPointerCancel={clearPressTimer}
                    onPointerLeave={clearPressTimer}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      clearPressTimer();
                      onLongPressFile(file);
                    }}
                    onClick={() => handleTileClick(file)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleTileClick(file);
                      }
                    }}
                    className="group relative select-none rounded-2xl bg-slate-50 dark:bg-[#172033] border border-slate-200 dark:border-slate-700/80 hover:border-blue-500 dark:hover:border-blue-400 p-3 flex flex-col justify-between gap-3 transition-all duration-150 shadow-[0_4px_0_rgba(15,23,42,0.08)] dark:shadow-[0_4px_0_#070B13] hover:-translate-y-0.5 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onLongPressFile(file);
                      }}
                      aria-label={`Menu aksi untuk ${file.originalName}`}
                      title="Unduh, Salin, Bagikan, atau Hapus"
                      className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-white/90 dark:bg-slate-900/90 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-blue-600 hover:text-white hover:border-blue-600 transition-colors cursor-pointer z-10"
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>

                    {/* Explorer / Gallery Thumbnail Preview Stage */}
                    <div className="h-28 rounded-xl bg-white dark:bg-[#0D131F] border border-slate-200/80 dark:border-slate-800 flex items-center justify-center relative overflow-hidden">
                      <VaultFileThumbnail
                        file={file}
                        passphrase={passphrase}
                        variant="gallery"
                      />
                      <span
                        title={
                          file.storageProvider === 'firestore' || file.inlineCiphertext
                            ? 'Terenkripsi AES-256-GCM · Brankas Cloud'
                            : 'Terenkripsi AES-256-GCM · Google Drive'
                        }
                        className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900/85 text-white font-mono text-[9px]"
                      >
                        {file.storageProvider === 'firestore' || file.storageProvider === 'both' ? (
                          <Cloud className="w-2.5 h-2.5 text-cyan-400" />
                        ) : (
                          <Lock className="w-2.5 h-2.5 text-emerald-400" />
                        )}
                        <span>
                          {file.storageProvider === 'firestore'
                            ? 'CLOUD'
                            : file.storageProvider === 'both'
                            ? 'CLOUD+DRIVE'
                            : 'AES'}
                        </span>
                      </span>
                      {isBusy && (
                        <span className="absolute inset-0 bg-slate-950/65 text-white text-xs font-semibold flex items-center justify-center">
                          Memproses...
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <p
                        title={file.originalName}
                        className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug break-words"
                      >
                        {file.originalName}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="truncate">
                          {formatBytes(file.originalSize)}
                          {savings > 0 ? ` (-${savings}%)` : ''}
                        </span>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDownload(file);
                          }}
                          disabled={isBusy}
                          title="Dekripsi, dekompresi lossless, dan unduh file asli langsung"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-sans text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <Download className="w-3 h-3" />
                          <span>{isBusy ? '...' : 'Unduh'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-4 text-center flex items-center justify-center gap-1.5">
              <FolderLock className="w-3.5 h-3.5 text-blue-500" />
              <span>
                Ketuk item untuk melihat pratinjau galeri/isi, atau tahan (klik titik tiga) untuk Unduh, Salin, Bagikan, atau Hapus.
              </span>
            </p>
          </div>
        ) : (
          /* Detail List Mode (with crisp gallery thumbnails!) */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Nama Item</th>
                  <th className="py-3 px-4 text-right">Asli</th>
                  <th className="py-3 px-4 text-right">Di Drive</th>
                  <th className="py-3 px-4 text-right">Hemat</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {files.map((file) => {
                  const savings = calcSavingsPercent(file.originalSize, file.encryptedSize);
                  const isBusy = downloadingId === file.fileId;
                  const canPreview = isTextPreviewable(file) || isMediaPreviewable(file);
                  return (
                    <tr
                      key={file.fileId}
                      onPointerDown={(e) => handlePointerDown(e, file)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={clearPressTimer}
                      onPointerCancel={clearPressTimer}
                      onPointerLeave={clearPressTimer}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        clearPressTimer();
                        onLongPressFile(file);
                      }}
                      className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors select-none"
                    >
                      <td className="py-3 px-4 max-w-xs">
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleTileClick(file)}
                            aria-label={`Buka ${file.originalName}`}
                            className="shrink-0 cursor-pointer"
                          >
                            <VaultFileThumbnail
                              file={file}
                              passphrase={passphrase}
                              variant="compact"
                            />
                          </button>
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => handleTileClick(file)}
                              className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 truncate block max-w-full text-left cursor-pointer"
                            >
                              {file.originalName}
                            </button>
                            <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              <span>{formatTimestampID(file.createdAt)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{file.encryptionAlgo}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatBytes(file.originalSize)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-900 dark:text-white font-medium tabular-nums whitespace-nowrap">
                        {formatBytes(file.encryptedSize)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {savings > 0 ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            -{savings}%
                          </span>
                        ) : (
                          <span className="text-slate-400">0%</span>
                        )}
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {canPreview && (
                            <button
                              type="button"
                              onClick={() => handleTileClick(file)}
                              disabled={isBusy}
                              title="Dekripsi dan lihat isi"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Buka</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDownload(file)}
                            disabled={isBusy}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Proses...' : 'Unduh'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenDetails(file)}
                            aria-label={`Detail ${file.originalName}`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                          >
                            <Info className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onLongPressFile(file)}
                            aria-label={`Menu popup ${file.originalName}`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(file)}
                            aria-label={`Hapus ${file.originalName}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
