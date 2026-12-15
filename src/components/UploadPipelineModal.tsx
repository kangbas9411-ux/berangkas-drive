import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  FileUp,
  FolderPlus,
  HardDrive,
  Loader2,
  Lock,
  Square,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { UploadTaskItem } from '../hooks/usePersistentUploadManager';
import { calcSavingsPercent, formatBytes } from '../lib/formatters';

interface UploadPipelineModalProps {
  open: boolean;
  targetCardId: string | null;
  targetCardName?: string;
  ownerEmail: string;
  accessToken: string | null;
  driveRemembered?: boolean;
  driveError?: string | null;
  queue: UploadTaskItem[];
  isProcessing: boolean;
  isConnectingDrive: boolean;
  autoUpload: boolean;
  onChangeAutoUpload: (next: boolean) => void;
  globalError: string | null;
  selectableItems: UploadTaskItem[];
  selectedPendingItems: UploadTaskItem[];
  allSelectableMarked: boolean;
  summary: {
    total: number;
    doneCount: number;
    pendingCount: number;
    markedCount: number;
    activeCount: number;
    avgProgress: number;
    hasResumableCheckpoint: boolean;
  };
  onAddFiles: (files: FileList | null, targetCardId: string | null) => void;
  onToggleSelectItem: (localId: string) => void;
  onToggleSelectAll: () => void;
  onRemoveSelected: () => void;
  onClearFinished: () => void;
  onConnectDriveNow: () => Promise<void>;
  onStartUpload: () => Promise<void>;
  onClose: () => void;
}

export const UploadPipelineModal: React.FC<UploadPipelineModalProps> = ({
  open,
  targetCardId,
  targetCardName,
  ownerEmail,
  accessToken,
  driveRemembered = false,
  driveError,
  queue,
  isProcessing,
  isConnectingDrive,
  autoUpload,
  onChangeAutoUpload,
  globalError,
  selectableItems,
  selectedPendingItems,
  allSelectableMarked,
  summary,
  onAddFiles,
  onToggleSelectItem,
  onToggleSelectAll,
  onRemoveSelected,
  onClearFinished,
  onConnectDriveNow,
  onStartUpload,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  if (!open) return null;

  const { pendingCount, markedCount, doneCount } = summary;
  const displayedError = (!accessToken ? driveError : null) || globalError;

  const handleCloseModal = () => {
    // Only clear completed items if user is completely done; never abort running or pending tasks!
    if (!isProcessing && doneCount > 0 && pendingCount === 0) {
      onClearFinished();
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-lg vault-popup-green rounded-2xl shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="upload-modal-title"
              className="font-display text-base sm:text-lg font-bold text-slate-900 truncate"
            >
              Unggah ke Drive {targetCardName ? `· ${targetCardName}` : ''}
            </h2>
            <p className="text-xs text-emerald-900/80 mt-0.5">
              {isProcessing
                ? 'Unggahan tetap berjalan di latar meski panel ini ditutup atau aplikasi beralih.'
                : 'Antrean dan progres unggahan tersimpan aman meski aplikasi ditutup.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="Sembunyikan panel unggah"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3.5">
          {/* Drive Connection & Auto-Upload Status Strip */}
          {accessToken || driveRemembered ? (
            <div className="px-3.5 py-2.5 rounded-xl bg-white/85 border border-emerald-600/45 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-emerald-950 truncate">
                    Google Drive Terhubung &amp; Diingat ({ownerEmail})
                  </p>
                  <p className="text-[11px] text-slate-700 leading-snug">
                    {accessToken
                      ? autoUpload
                        ? 'File yang dipilih otomatis diproses, dienkripsi & diunggah ke Google Drive.'
                        : 'Tandai file yang ingin diunggah lalu klik Unggah Sekaligus.'
                      : 'Akun Drive diingat. Sesi baru perlu 1x klik tombol Unggah untuk melanjutkan.'}
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 cursor-pointer shrink-0 select-none">
                <input
                  type="checkbox"
                  checked={autoUpload}
                  onChange={(e) => onChangeAutoUpload(e.target.checked)}
                  className="rounded accent-emerald-600 cursor-pointer"
                />
                <span>Otomatis</span>
              </label>
            </div>
          ) : (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-400 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <HardDrive className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900">
                    Hubungkan Drive ({ownerEmail})
                  </p>
                  <p className="text-[11px] text-slate-700 leading-snug">
                    File kecil (&le; 450 KB) otomatis masuk ke Brankas Cloud. Untuk video/file besar (&gt; 450 KB), hubungkan Google Drive cukup 1 kali.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void onConnectDriveNow()}
                disabled={isConnectingDrive || isProcessing}
                className="px-3 py-1.5 text-xs font-bold rounded-xl vault-btn-save cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {isConnectingDrive ? 'Membuka...' : 'Hubungkan Drive'}
              </button>
            </div>
          )}

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              onAddFiles(e.dataTransfer.files, targetCardId);
            }}
            className={`border-2 border-dashed rounded-xl p-5 text-center transition-colors ${
              isDragging
                ? 'border-emerald-700 bg-white/95'
                : 'border-emerald-600/45 bg-white/80 hover:border-emerald-700'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                onAddFiles(e.target.files, targetCardId);
                e.target.value = '';
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
              className="hidden"
              onChange={(e) => {
                onAddFiles(e.target.files, targetCardId);
                e.target.value = '';
              }}
            />
            <div className="w-9 h-9 rounded-xl bg-emerald-100 border border-emerald-400/60 flex items-center justify-center text-emerald-700 mx-auto mb-2.5">
              <FileUp className="w-4 h-4" />
            </div>
            <p className="text-sm font-semibold text-slate-900 mb-1">
              Seret banyak file ke sini atau pilih dari perangkat
            </p>
            <p className="text-xs text-slate-600 mb-3.5">
              Bisa tambah beberapa kali (termasuk puluhan video) lalu pantau sambil buka kartu lain
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary transition-colors cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Pilih Banyak File</span>
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary transition-colors cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Pilih Folder</span>
              </button>
            </div>
          </div>

          {displayedError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{displayedError}</span>
            </div>
          )}

          {queue.length > 0 && (
            <div className="space-y-2">
              {/* Batch Marking Toolbar */}
              {(selectableItems.length > 0 || (doneCount > 0 && !isProcessing)) && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/85 border border-emerald-500/35 text-xs">
                  {selectableItems.length > 0 ? (
                    <button
                      type="button"
                      onClick={onToggleSelectAll}
                      disabled={isProcessing}
                      className="inline-flex items-center gap-1.5 font-semibold text-slate-800 hover:text-emerald-800 cursor-pointer disabled:opacity-50"
                    >
                      {allSelectableMarked ? (
                        <CheckSquare className="w-4 h-4 text-emerald-700" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-500" />
                      )}
                      <span>
                        {allSelectableMarked ? 'Batal Tandai Semua' : 'Tandai Semua'} ({markedCount}/
                        {pendingCount})
                      </span>
                    </button>
                  ) : (
                    <span className="font-semibold text-emerald-800">
                      Semua file selesai ({doneCount})
                    </span>
                  )}

                  <div className="flex items-center gap-3">
                    {doneCount > 0 && !isProcessing && (
                      <button
                        type="button"
                        onClick={onClearFinished}
                        className="text-emerald-800 hover:text-emerald-950 font-semibold cursor-pointer"
                      >
                        Bersihkan Selesai
                      </button>
                    )}
                    {markedCount > 0 && !isProcessing && (
                      <button
                        type="button"
                        onClick={onRemoveSelected}
                        className="inline-flex items-center gap-1 text-red-700 hover:text-red-800 font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Ditandai</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="border border-emerald-500/35 rounded-xl divide-y divide-emerald-500/25 overflow-hidden">
                {queue.map((item) => {
                  const savings =
                    item.encryptedSize !== undefined
                      ? calcSavingsPercent(item.fileSize, item.encryptedSize)
                      : null;
                  const canToggle = !isProcessing && (item.stage === 'antre' || item.stage === 'gagal');

                  return (
                    <div
                      key={item.localId}
                      onClick={() => {
                        if (canToggle) onToggleSelectItem(item.localId);
                      }}
                      className={`p-3.5 transition-colors ${
                        item.selected && canToggle ? 'bg-emerald-50/95' : 'bg-white/90'
                      } ${canToggle ? 'cursor-pointer hover:bg-emerald-50/70' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-3 mb-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {(item.stage === 'antre' || item.stage === 'gagal') && (
                            <span className="mt-0.5 shrink-0 text-emerald-700">
                              {item.selected ? (
                                <CheckSquare className="w-4 h-4" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400" />
                              )}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-medium text-slate-900 truncate">
                              {item.fileName}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-600 font-mono tabular-nums mt-0.5">
                              <span>Asli: {formatBytes(item.fileSize)}</span>
                              {item.encryptedSize !== undefined && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Di Drive: {formatBytes(item.encryptedSize)}</span>
                                </>
                              )}
                              {savings !== null && savings > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-emerald-700 font-semibold">
                                    Hemat {savings}%
                                  </span>
                                </>
                              )}
                              {item.resumeCheckpoint && item.stage === 'antre' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-700 font-semibold">
                                    Terjeda {item.progress}%
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 text-xs font-medium">
                          {item.stage === 'antre' && (
                            <span
                              className={
                                item.selected ? 'text-emerald-800 font-semibold' : 'text-slate-500'
                              }
                            >
                              {item.resumeCheckpoint
                                ? `Siap Lanjut (${item.progress}%)`
                                : item.selected
                                ? 'Ditandai'
                                : 'Tidak ditandai'}
                            </span>
                          )}
                          {item.stage === 'kompresi' && (
                            <span className="inline-flex items-center gap-1 text-blue-700">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Kompresi...
                            </span>
                          )}
                          {item.stage === 'enkripsi' && (
                            <span className="inline-flex items-center gap-1 text-blue-700">
                              <Lock className="w-3.5 h-3.5" />
                              Enkripsi...
                            </span>
                          )}
                          {item.stage === 'unggah' && (
                            <span className="inline-flex items-center gap-1 text-blue-700 tabular-nums">
                              <UploadCloud className="w-3.5 h-3.5" />
                              {item.progress}%
                            </span>
                          )}
                          {item.stage === 'selesai' && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-4 h-4" />
                              Tersimpan
                            </span>
                          )}
                          {item.stage === 'offline_queued' && (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                              <CheckCircle2 className="w-4 h-4" />
                              Antre Offline
                            </span>
                          )}
                          {item.stage === 'gagal' && (
                            <span className="inline-flex items-center gap-1 text-red-600">
                              <AlertCircle className="w-4 h-4" />
                              Gagal
                            </span>
                          )}
                        </div>
                      </div>

                      {(item.stage !== 'antre' || item.progress > 0) && (
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-200 ${
                              item.stage === 'gagal'
                                ? 'bg-red-500'
                                : item.stage === 'offline_queued' || item.stage === 'antre'
                                ? 'bg-amber-500'
                                : item.stage === 'selesai'
                                ? 'bg-emerald-600'
                                : 'bg-blue-600'
                            }`}
                            style={{ width: `${item.progress}%` }}
                          />
                        </div>
                      )}

                      {item.error && <p className="text-xs text-red-700 mt-2">{item.error}</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-emerald-950 font-mono tabular-nums">
            {doneCount} selesai · {markedCount > 0 ? `${markedCount} ditandai` : `${pendingCount} antre`}
          </span>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleCloseModal}
              className="px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary cursor-pointer"
            >
              {isProcessing
                ? 'Sembunyikan'
                : doneCount > 0 && pendingCount === 0
                ? 'Selesai'
                : 'Tutup'}
            </button>
            {pendingCount > 0 && (
              <button
                type="button"
                onClick={() => void onStartUpload()}
                disabled={isProcessing}
                className="px-4 py-2 text-xs sm:text-sm font-bold rounded-xl vault-btn-save transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isProcessing
                  ? 'Mengunggah...'
                  : !accessToken && !driveRemembered
                  ? `Hubungkan & Unggah (${markedCount > 0 ? markedCount : pendingCount})`
                  : !accessToken
                  ? `Aktifkan & Unggah (${markedCount > 0 ? markedCount : pendingCount})`
                  : summary.hasResumableCheckpoint
                  ? `Lanjutkan Unggah (${markedCount > 0 ? markedCount : pendingCount})`
                  : `Unggah Sekaligus (${markedCount > 0 ? markedCount : pendingCount})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
