import React, { useRef } from 'react';
import {
  ArrowLeft,
  Cloud,
  Download,
  Eye,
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
    <section className="flex-1 w-full min-w-0 flex flex-col bg-white dark:bg-[#0D131F]">
      {/* Ultra-Thin Full-Width Card Header Bar (no outer border/margins) */}
      <div
        className={`w-full px-2.5 sm:px-4 py-1.5 text-white ${theme.bg} border-b border-white/15 flex items-center justify-between gap-2 min-w-0`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali ke semua kartu"
            className="p-1.5 rounded-lg bg-black/25 hover:bg-black/35 border border-white/20 text-white transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>

          <Card3DIcon
            cardId={activeCard.cardId}
            icon={activeCard.icon}
            color={activeCard.color}
            size="xs"
          />

          <div className="min-w-0 flex-1">
            <h1 className="font-display text-xs sm:text-sm font-bold text-white truncate leading-tight">
              {activeCard.name}
            </h1>
            <p className="font-mono text-[10px] text-white/80 tabular-nums truncate leading-tight">
              {files.length} file · {formatBytes(totalBytes)}
            </p>
          </div>
        </div>

        {/* Ultra-Compact Action Strip */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <div
            role="group"
            aria-label="Tampilan folder"
            className="inline-flex items-center p-0.5 rounded-lg bg-black/25 border border-white/20"
          >
            <button
              type="button"
              onClick={() => onChangeFolderViewMode('grid')}
              title={isGalleryFolder ? 'Tampilan Galeri' : 'Tampilan Grid'}
              aria-label={isGalleryFolder ? 'Tampilan Galeri' : 'Tampilan Grid'}
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                folderViewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-white/85 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3 h-3" />
              <span className="hidden sm:inline">{isGalleryFolder ? 'Galeri' : 'Grid'}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeFolderViewMode('list')}
              title="Tampilan Daftar"
              aria-label="Tampilan Daftar"
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                folderViewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-white/85 hover:text-white'
              }`}
            >
              <List className="w-3 h-3" />
              <span className="hidden sm:inline">Daftar</span>
            </button>
          </div>

          {supportsQuickEntry && (
            <button
              type="button"
              onClick={onOpenQuickEntry}
              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] sm:text-xs font-semibold text-white bg-black/25 hover:bg-black/35 border border-white/25 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>
                {activeCard.cardId === 'url'
                  ? 'URL'
                  : activeCard.cardId === 'html'
                  ? 'HTML'
                  : 'Catatan'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-[10px] sm:text-xs font-bold text-slate-900 bg-white hover:bg-slate-100 rounded-lg shadow-xs cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3 h-3" />
            <span>Unggah</span>
          </button>
        </div>
      </div>

      {/* Edge-to-Edge Slim Filter & Search Bar */}
      <div className="w-full px-2.5 sm:px-4 py-2 border-b border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/90 dark:bg-[#111827] min-w-0">
        <div className="flex items-center gap-1 overflow-x-auto max-w-full no-scrollbar">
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
              className={`px-2.5 py-1 text-[11px] font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                categoryFilter === tab.id
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-56 md:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder={`Cari di ${activeCard.name}...`}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#0B101B] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Full-Bleed Folder Content Area (No outer borders/side margins) */}
      <div className="flex-1 w-full min-w-0">
        {filesLoading ? (
          <div className="p-2.5 sm:p-4 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2 sm:gap-3">
            {[1, 2, 3, 4, 5, 6].map((item) => (
              <div
                key={item}
                className="aspect-square rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : files.length === 0 ? (
          <div className="py-14 px-5 text-center max-w-md mx-auto">
            <div className="mx-auto mb-3.5 flex justify-center">
              <Card3DIcon
                cardId={activeCard.cardId}
                icon={activeCard.icon}
                color={activeCard.color}
                size="md"
              />
            </div>
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-1">
              Folder {activeCard.name} Masih Kosong
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mb-4 leading-relaxed">
              Unggah file atau simpan catatan/URL/HTML ke ruang {activeCard.name}. Catatan dan file kecil otomatis tersimpan di Brankas Cloud, sementara file besar masuk ke Google Drive dalam bentuk terenkripsi AES-256-GCM.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {supportsQuickEntry && (
                <button
                  type="button"
                  onClick={onOpenQuickEntry}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Data
                </button>
              )}
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl vault-btn-save cursor-pointer shadow-[0_3px_0_#064E3B] active:translate-y-0.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Unggah File
              </button>
            </div>
          </div>
        ) : folderViewMode === 'grid' ? (
          /* Compact 3-Column+ Full-Screen Gallery & File Grid */
          <div className="p-2 sm:p-4">
            <div
              className={
                isGalleryFolder
                  ? 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-1.5 sm:gap-2.5'
                  : 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2 sm:gap-3'
              }
            >
              {files.map((file) => {
                const savings = calcSavingsPercent(file.originalSize, file.encryptedSize);
                const isBusy = downloadingId === file.fileId;
                const isMedia = isMediaPreviewable(file);
                const hasVisibleThumb = isMedia && Boolean(file.encryptedThumb && passphrase);
                const isVideo = isVideoVaultFile(file);

                if (isMedia && isGalleryFolder) {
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
                      className="group relative aspect-square select-none rounded-xl overflow-hidden bg-slate-100 dark:bg-[#131B2B] hover:ring-2 hover:ring-blue-500 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <VaultFileThumbnail
                        file={file}
                        passphrase={passphrase}
                        variant="gallery"
                      />

                      {isVideo && hasVisibleThumb && (
                        <span className="pointer-events-none absolute top-1 left-1 px-1 py-0.5 rounded bg-black/65 text-white font-mono text-[8px] font-bold tracking-wide">
                          VIDEO
                        </span>
                      )}

                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onLongPressFile(file);
                        }}
                        aria-label={`Menu aksi untuk ${file.originalName}`}
                        title="Unduh, Salin, Bagikan, atau Hapus"
                        className="absolute top-1 right-1 p-1 rounded-md bg-black/50 hover:bg-blue-600 text-white backdrop-blur-xs transition-colors cursor-pointer z-10"
                      >
                        <MoreVertical className="w-3 h-3" />
                      </button>

                      <div className="absolute inset-x-0 bottom-0 px-1.5 pb-1 pt-4 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-white flex items-end justify-between gap-1">
                        <div className="min-w-0 flex-1">
                          <p
                            title={file.originalName}
                            className="text-[10px] font-medium leading-tight truncate"
                          >
                            {file.originalName}
                          </p>
                          <p className="text-[8px] font-mono text-white/75 tabular-nums truncate">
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
                          className="p-1 rounded-md bg-emerald-600/90 hover:bg-emerald-500 text-white shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-2.5 h-2.5" />
                        </button>
                      </div>

                      {isBusy && (
                        <span className="absolute inset-0 bg-slate-950/70 text-white text-[10px] font-semibold flex items-center justify-center z-20">
                          Proses...
                        </span>
                      )}
                    </div>
                  );
                }

                // Compact small file tile (3 per row on phone, minimal clean tile)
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
                    className="group relative select-none rounded-xl bg-slate-50 dark:bg-[#151E30] hover:bg-slate-100 dark:hover:bg-[#1B263B] p-1.5 sm:p-2 flex flex-col justify-between gap-1.5 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                      className="absolute top-1.5 right-1.5 p-1 rounded-md bg-white/85 dark:bg-slate-900/85 text-slate-600 dark:text-slate-300 hover:bg-blue-600 hover:text-white transition-colors cursor-pointer z-10"
                    >
                      <MoreVertical className="w-3 h-3" />
                    </button>

                    {/* Compact Preview Stage */}
                    <div className="h-16 sm:h-20 rounded-lg bg-white dark:bg-[#0B101B] flex items-center justify-center relative overflow-hidden">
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
                        className="absolute bottom-1 left-1 inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-slate-900/80 text-white font-mono text-[8px] leading-none"
                      >
                        {file.storageProvider === 'firestore' || file.storageProvider === 'both' ? (
                          <Cloud className="w-2 h-2 text-cyan-400" />
                        ) : (
                          <Lock className="w-2 h-2 text-emerald-400" />
                        )}
                        <span>
                          {file.storageProvider === 'firestore'
                            ? 'CLOUD'
                            : file.storageProvider === 'both'
                            ? 'C+D'
                            : 'AES'}
                        </span>
                      </span>
                      {isBusy && (
                        <span className="absolute inset-0 bg-slate-950/65 text-white text-[10px] font-semibold flex items-center justify-center">
                          Proses...
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <p
                        title={file.originalName}
                        className="text-[10px] sm:text-[11px] font-semibold text-slate-900 dark:text-white line-clamp-2 leading-tight break-words"
                      >
                        {file.originalName}
                      </p>
                      <div className="flex items-center justify-between gap-1 text-[9px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="truncate">
                          {formatBytes(file.originalSize)}
                          {savings > 0 ? ` -${savings}%` : ''}
                        </span>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDownload(file);
                          }}
                          disabled={isBusy}
                          aria-label={`Unduh ${file.originalName}`}
                          title="Dekripsi dan unduh file asli"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-sans text-[9px] font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <Download className="w-2.5 h-2.5" />
                          <span className="hidden sm:inline">{isBusy ? '...' : 'Unduh'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Detail List Mode (edge-to-edge, compact thumbnails) */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3">Nama Item</th>
                  <th className="py-2.5 px-3 text-right">Asli</th>
                  <th className="py-2.5 px-3 text-right">Tersimpan</th>
                  <th className="py-2.5 px-3 text-right">Hemat</th>
                  <th className="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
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
                      <td className="py-2 px-3 max-w-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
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
                            <div className="flex flex-wrap items-center gap-x-1 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                              <span>{formatTimestampID(file.createdAt)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{file.encryptionAlgo}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-[11px] text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatBytes(file.originalSize)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-[11px] text-slate-900 dark:text-white font-medium tabular-nums whitespace-nowrap">
                        {formatBytes(file.encryptedSize)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-[11px] tabular-nums whitespace-nowrap">
                        {savings > 0 ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            -{savings}%
                          </span>
                        ) : (
                          <span className="text-slate-400">0%</span>
                        )}
                      </td>
                      <td
                        className="py-2 px-3 text-right whitespace-nowrap"
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {canPreview && (
                            <button
                              type="button"
                              onClick={() => handleTileClick(file)}
                              disabled={isBusy}
                              title="Dekripsi dan lihat isi"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Buka</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDownload(file)}
                            disabled={isBusy}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/15 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-500/25 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Download className="w-3 h-3" />
                            <span>{isBusy ? '...' : 'Unduh'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenDetails(file)}
                            aria-label={`Detail ${file.originalName}`}
                            className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                          >
                            <Info className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onLongPressFile(file)}
                            aria-label={`Menu popup ${file.originalName}`}
                            className="p-1 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(file)}
                            aria-label={`Hapus ${file.originalName}`}
                            className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
