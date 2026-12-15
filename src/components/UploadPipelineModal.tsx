import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import {
  compressLossless,
  computeSha256Hex,
  encryptVaultContainer,
  yieldToUi,
} from '../lib/cryptoVault';
import {
  DriveAuthExpiredError,
  ensureVaultFolder,
  uploadEncryptedBlobToDrive,
  uploadStreamingVlt2ToDrive,
} from '../lib/driveClient';
import { createVaultFileRecord } from '../lib/vaultFirestore';
import {
  cacheEncryptedContainer,
  enqueueOfflineUpload,
} from '../lib/offlineVaultStore';
import { calcSavingsPercent, formatBytes, inferCategory } from '../lib/formatters';
import { generateSafeId, inferCardIdFromFile, VAULT_LIMITS } from '../types/vault';

const LARGE_STREAMING_THRESHOLD_BYTES = 16 * 1024 * 1024; // > 16 MiB uses chunked streaming VLT2
const MAX_OFFLINE_QUEUE_BYTES = 20 * 1024 * 1024; // > 20 MiB requires online upload to avoid mobile OOM

interface QueuedFileItem {
  localId: string;
  file: File;
  selected: boolean;
  stage: 'antre' | 'kompresi' | 'enkripsi' | 'unggah' | 'selesai' | 'offline_queued' | 'gagal';
  progress: number;
  compressedSize?: number;
  encryptedSize?: number;
  compressionAlgo?: 'gzip' | 'none';
  error?: string;
}

interface UploadPipelineModalProps {
  open: boolean;
  targetCardId: string | null;
  targetCardName?: string;
  ownerUid: string;
  ownerEmail: string;
  passphrase: string | null;
  accessToken: string | null;
  driveRemembered?: boolean;
  cachedFolderId: string;
  onFolderResolved: (folderId: string) => void;
  onRequestUnlock: () => void;
  onRequestDriveAuth: () => Promise<string | null>;
  driveError?: string | null;
  onClearDriveError?: () => void;
  onClose: () => void;
}

export const UploadPipelineModal: React.FC<UploadPipelineModalProps> = ({
  open,
  targetCardId,
  targetCardName,
  ownerUid,
  ownerEmail,
  passphrase,
  accessToken,
  driveRemembered = false,
  cachedFolderId,
  onFolderResolved,
  onRequestUnlock,
  onRequestDriveAuth,
  driveError,
  onClearDriveError,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const isProcessingRef = useRef(false);
  const [queue, setQueue] = useState<QueuedFileItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isConnectingDrive, setIsConnectingDrive] = useState(false);
  const [autoUpload, setAutoUpload] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const updateItem = useCallback((localId: string, patch: Partial<QueuedFileItem>) => {
    setQueue((prev) =>
      prev.map((item) => {
        if (item.localId !== localId) return item;
        const keys = Object.keys(patch) as Array<keyof QueuedFileItem>;
        if (keys.length === 1 && keys[0] === 'progress' && item.progress === patch.progress) {
          return item;
        }
        return { ...item, ...patch };
      })
    );
  }, []);

  const executeUploadBatch = useCallback(
    async (itemsToProcess: QueuedFileItem[], initialToken: string | null) => {
      if (!passphrase || itemsToProcess.length === 0) return;
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      let token = initialToken;
      let wakeLockSentinel: { release: () => Promise<void> } | null = null;
      try {
        const navWithWakeLock = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (navWithWakeLock.wakeLock) {
          wakeLockSentinel = await navWithWakeLock.wakeLock.request('screen');
        }
      } catch {
        // Wake Lock is optional and not supported on all browsers
      }

      try {
      let folderId = cachedFolderId || '';
      if (online && token) {
        try {
          folderId = await ensureVaultFolder(token, cachedFolderId || undefined);
        } catch (err) {
          if (err instanceof DriveAuthExpiredError) {
            const refreshed = await onRequestDriveAuth();
            if (!refreshed) {
              const msg =
                'Sesi izin Google Drive berakhir dan gagal disegarkan. Klik Unggah untuk menghubungkan ulang.';
              itemsToProcess.forEach((it) =>
                updateItem(it.localId, { stage: 'gagal', error: msg })
              );
              throw new Error(msg);
            }
            token = refreshed;
            folderId = await ensureVaultFolder(token, cachedFolderId || undefined);
          } else {
            const msg =
              err instanceof Error ? err.message : 'Gagal mengakses folder BrankasDrive di Google Drive.';
            itemsToProcess.forEach((it) =>
              updateItem(it.localId, { stage: 'gagal', error: msg })
            );
            throw err;
          }
        }

        if (folderId && folderId !== cachedFolderId) {
          onFolderResolved(folderId);
        }
      }

      const processSingleItem = async (item: QueuedFileItem) => {
        try {
          const safeOriginalName = (item.file.name || 'file-tanpa-nama').slice(
            0,
            VAULT_LIMITS.maxFileNameLength
          );
          const safeMimeType = (item.file.type || 'application/octet-stream').slice(
            0,
            VAULT_LIMITS.maxMimeTypeLength
          );
          const resolvedCardId = targetCardId || inferCardIdFromFile(safeOriginalName, safeMimeType);
          const fileId = generateSafeId('vlt');
          const driveFileName = `${fileId}.vlt`;

          // Large file path (> 16 MiB): stream chunked VLT2 encryption + Drive Resumable Upload
          // so mobile browsers only use ~10 MiB RAM regardless of video/file size.
          if (item.file.size > LARGE_STREAMING_THRESHOLD_BYTES) {
            if (!online || !token) {
              throw new Error(
                'File di atas 16 MB memerlukan koneksi internet & sesi Google Drive aktif agar tidak memenuhi memori perangkat.'
              );
            }

            updateItem(item.localId, {
              stage: 'enkripsi',
              progress: 5,
              compressedSize: item.file.size,
              compressionAlgo: 'none',
              error: undefined,
            });
            await yieldToUi();

            const runStreaming = async (activeToken: string) =>
              uploadStreamingVlt2ToDrive({
                accessToken: activeToken,
                folderId,
                driveFileName,
                file: item.file,
                passphrase,
                onStage: (stage, encryptedSize) => {
                  updateItem(item.localId, { stage, encryptedSize });
                },
                onProgress: (pct) => {
                  updateItem(item.localId, { progress: pct });
                },
              });

            let streamed;
            try {
              streamed = await runStreaming(token);
            } catch (err) {
              if (err instanceof DriveAuthExpiredError) {
                const refreshed = await onRequestDriveAuth();
                if (!refreshed) throw err;
                token = refreshed;
                folderId = await ensureVaultFolder(token, folderId || cachedFolderId || undefined);
                streamed = await runStreaming(token);
              } else {
                throw err;
              }
            }

            await createVaultFileRecord({
              fileId,
              ownerUid,
              ownerEmail,
              cardId: resolvedCardId,
              entryKind: 'file',
              driveFileId: streamed.id,
              driveFileName: streamed.name || driveFileName,
              driveFolderId: folderId,
              originalName: safeOriginalName,
              mimeType: safeMimeType,
              category: inferCategory(safeOriginalName, safeMimeType),
              originalSize: item.file.size,
              compressedSize: item.file.size,
              encryptedSize: streamed.encryptedSize,
              compressionAlgo: 'none',
              encryptionAlgo: 'AES-256-GCM',
              sha256: streamed.sha256,
            });

            updateItem(item.localId, {
              stage: 'selesai',
              progress: 100,
              encryptedSize: streamed.encryptedSize,
              selected: false,
            });
            return;
          }

          // Standard file path (<= 16 MiB): lossless compression + VLT1 AES-256-GCM
          updateItem(item.localId, { stage: 'kompresi', progress: 15, error: undefined });
          await yieldToUi();

          let buffer: ArrayBuffer | null = await item.file.arrayBuffer();
          let originalBytes: Uint8Array | null = new Uint8Array(buffer);
          const originalSize = originalBytes.byteLength;
          const sha256 = await computeSha256Hex(originalBytes);
          const { payload: compressedPayload, algo } = compressLossless(originalBytes, {
            fileName: safeOriginalName,
            mimeType: safeMimeType,
          });
          const compressedSize = compressedPayload.byteLength;

          updateItem(item.localId, {
            stage: 'enkripsi',
            progress: 40,
            compressedSize,
            compressionAlgo: algo,
          });
          await yieldToUi();

          const encryptedContainer = await encryptVaultContainer(compressedPayload, algo, passphrase);
          // Release raw input buffers ASAP so mobile GC can reclaim memory before network upload
          buffer = null;
          originalBytes = null;

          // Cache smaller encrypted containers locally for offline viewing/decryption
          if (encryptedContainer.byteLength <= MAX_OFFLINE_QUEUE_BYTES) {
            await cacheEncryptedContainer(fileId, encryptedContainer);
          }

          if (!online || !token) {
            if (encryptedContainer.byteLength > MAX_OFFLINE_QUEUE_BYTES) {
              throw new Error(
                'Ukuran file melebihi batas antrean offline (20 MB). Hubungkan internet untuk mengunggah langsung.'
              );
            }

            await enqueueOfflineUpload({
              fileId,
              ownerUid,
              ownerEmail,
              cardId: resolvedCardId,
              entryKind: 'file',
              driveFileName,
              originalName: safeOriginalName,
              mimeType: safeMimeType,
              category: inferCategory(safeOriginalName, safeMimeType),
              originalSize,
              compressedSize,
              encryptedSize: encryptedContainer.byteLength,
              compressionAlgo: algo,
              encryptionAlgo: 'AES-256-GCM',
              sha256,
              encryptedBytes: encryptedContainer,
              createdAtMs: Date.now(),
            });

            updateItem(item.localId, {
              stage: 'offline_queued',
              progress: 100,
              encryptedSize: encryptedContainer.byteLength,
              selected: false,
            });
            return;
          }

          updateItem(item.localId, {
            stage: 'unggah',
            progress: 55,
            encryptedSize: encryptedContainer.byteLength,
          });

          let uploaded;
          try {
            uploaded = await uploadEncryptedBlobToDrive(
              token,
              folderId,
              driveFileName,
              encryptedContainer,
              (pct) => {
                updateItem(item.localId, { progress: 55 + Math.round(pct * 0.4) });
              }
            );
          } catch (err) {
            if (err instanceof DriveAuthExpiredError) {
              const refreshed = await onRequestDriveAuth();
              if (!refreshed) throw err;
              token = refreshed;
              uploaded = await uploadEncryptedBlobToDrive(
                token,
                folderId,
                driveFileName,
                encryptedContainer,
                (pct) => {
                  updateItem(item.localId, { progress: 55 + Math.round(pct * 0.4) });
                }
              );
            } else {
              throw err;
            }
          }

          await createVaultFileRecord({
            fileId,
            ownerUid,
            ownerEmail,
            cardId: resolvedCardId,
            entryKind: 'file',
            driveFileId: uploaded.id,
            driveFileName: uploaded.name || driveFileName,
            driveFolderId: folderId,
            originalName: safeOriginalName,
            mimeType: safeMimeType,
            category: inferCategory(safeOriginalName, safeMimeType),
            originalSize,
            compressedSize,
            encryptedSize: encryptedContainer.byteLength,
            compressionAlgo: algo,
            encryptionAlgo: 'AES-256-GCM',
            sha256,
          });

          updateItem(item.localId, { stage: 'selesai', progress: 100, selected: false });
        } catch (fileErr) {
          updateItem(item.localId, {
            stage: 'gagal',
            error:
              fileErr instanceof Error ? fileErr.message : 'Gagal memproses atau mengunggah file.',
          });
        }
      };

      // Streamed VLT2 files (>16 MiB) only hold ~10 MiB RAM each, so 2 concurrent workers stay fast & safe on mobile.
      // Only medium in-memory VLT1 files (5-16 MiB) serialize at 1 worker to keep peak RAM low.
      const hasMediumInMemoryFile = itemsToProcess.some(
        (it) => it.file.size > 5 * 1024 * 1024 && it.file.size <= LARGE_STREAMING_THRESHOLD_BYTES
      );
      const concurrency = hasMediumInMemoryFile ? 1 : 2;

      let cursor = 0;
      const workers = Array.from({ length: Math.min(concurrency, itemsToProcess.length) }, async () => {
        while (cursor < itemsToProcess.length) {
          const nextIdx = cursor++;
          const target = itemsToProcess[nextIdx];
          if (target) {
            await processSingleItem(target);
            await yieldToUi();
          }
        }
      });
      await Promise.all(workers);
      } finally {
        if (wakeLockSentinel) {
          void wakeLockSentinel.release().catch(() => {
            // ignore
          });
        }
      }
    },
    [
      cachedFolderId,
      onFolderResolved,
      onRequestDriveAuth,
      ownerEmail,
      ownerUid,
      passphrase,
      targetCardId,
      updateItem,
    ]
  );

  // Automatic upload mode when user explicitly checks "Otomatis"
  // Notice isProcessing is intentionally NOT in dependencies to prevent infinite retry loops on error.
  useEffect(() => {
    if (!open || !autoUpload || !passphrase || !accessToken || isProcessingRef.current) return;
    const readyItems = queue.filter((q) => q.stage === 'antre' && q.selected);
    if (readyItems.length === 0) return;

    isProcessingRef.current = true;
    setIsProcessing(true);
    setGlobalError(null);

    void executeUploadBatch(readyItems, accessToken)
      .catch((err) => {
        setGlobalError(err instanceof Error ? err.message : 'Gagal mengunggah otomatis ke Drive.');
      })
      .finally(() => {
        isProcessingRef.current = false;
        setIsProcessing(false);
      });
  }, [open, autoUpload, passphrase, accessToken, queue, executeUploadBatch]);

  if (!open) return null;

  const addFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setGlobalError(null);
    onClearDriveError?.();
    const nextItems: QueuedFileItem[] = Array.from(files).map((file) => ({
      localId: generateSafeId('q'),
      file,
      selected: true,
      stage: 'antre',
      progress: 0,
    }));
    setQueue((prev) => [...prev, ...nextItems]);
  };

  const toggleSelectItem = (localId: string) => {
    if (isProcessing) return;
    setQueue((prev) =>
      prev.map((item) =>
        item.localId === localId && (item.stage === 'antre' || item.stage === 'gagal')
          ? { ...item, selected: !item.selected }
          : item
      )
    );
  };

  const selectableItems = queue.filter((q) => q.stage === 'antre' || q.stage === 'gagal');
  const selectedPendingItems = selectableItems.filter((q) => q.selected);
  const allSelectableMarked =
    selectableItems.length > 0 && selectedPendingItems.length === selectableItems.length;

  const handleToggleSelectAll = () => {
    if (isProcessing || selectableItems.length === 0) return;
    const nextValue = !allSelectableMarked;
    setQueue((prev) =>
      prev.map((item) =>
        item.stage === 'antre' || item.stage === 'gagal'
          ? { ...item, selected: nextValue }
          : item
      )
    );
  };

  const handleRemoveSelected = () => {
    if (isProcessing) return;
    setQueue((prev) =>
      prev.filter((item) => !(item.selected && (item.stage === 'antre' || item.stage === 'gagal')))
    );
  };

  const handleConnectDriveNow = async () => {
    setGlobalError(null);
    onClearDriveError?.();
    setIsConnectingDrive(true);
    try {
      const token = await onRequestDriveAuth();
      if (!token) {
        setGlobalError('Izin akses Google Drive diperlukan untuk menyimpan file ke Drive.');
      }
    } finally {
      setIsConnectingDrive(false);
    }
  };

  const handleStartUpload = async () => {
    if (isProcessingRef.current) return;
    setGlobalError(null);
    onClearDriveError?.();

    if (!passphrase) {
      onRequestUnlock();
      return;
    }

    const targets = selectedPendingItems.length > 0 ? selectedPendingItems : selectableItems;
    if (targets.length === 0) return;

    isProcessingRef.current = true;
    setIsProcessing(true);

    try {
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      let token = accessToken;
      if (isOnline && !token) {
        token = await onRequestDriveAuth();
        if (!token) {
          setGlobalError('Izin akses Google Drive diperlukan untuk menyimpan file ke Drive.');
          return;
        }
      }

      await executeUploadBatch(targets, token);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Gagal memulai proses unggahan.');
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  };

  const pendingCount = selectableItems.length;
  const markedCount = selectedPendingItems.length;
  const doneCount = queue.filter((q) => q.stage === 'selesai' || q.stage === 'offline_queued').length;
  const displayedError = (!accessToken ? driveError : null) || globalError;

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
              Tandai banyak file atau folder sekaligus, lalu unggah dalam satu proses.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!isProcessing) {
                setQueue([]);
                setGlobalError(null);
                onClose();
              }
            }}
            disabled={isProcessing}
            aria-label="Tutup panel unggah"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer disabled:opacity-40 shrink-0"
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
                        ? 'File yang dipilih langsung otomatis diproses, dienkripsi & diunggah ke Google Drive akun Anda.'
                        : 'Tandai file yang ingin diunggah lalu klik Unggah Sekaligus.'
                      : 'Akun Drive diingat. Sesi browser baru perlu 1x klik konfirmasi saat tombol Unggah ditekan.'}
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 cursor-pointer shrink-0 select-none">
                <input
                  type="checkbox"
                  checked={autoUpload}
                  onChange={(e) => setAutoUpload(e.target.checked)}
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
                    Klik Hubungkan Drive sekali saja agar akun ini diingat dan file langsung masuk ke folder BrankasDrive Vault.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleConnectDriveNow()}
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
              addFiles(e.dataTransfer.files);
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
                addFiles(e.target.files);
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
                addFiles(e.target.files);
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
              Bisa tambah beberapa kali lalu tandai file mana saja yang ingin diunggah sekaligus
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessing}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary transition-colors cursor-pointer disabled:opacity-50"
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Pilih Banyak File</span>
              </button>
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                disabled={isProcessing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary transition-colors cursor-pointer disabled:opacity-50"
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
              {selectableItems.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/85 border border-emerald-500/35 text-xs">
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    disabled={isProcessing}
                    className="inline-flex items-center gap-1.5 font-semibold text-slate-800 hover:text-emerald-800 cursor-pointer disabled:opacity-50"
                  >
                    {allSelectableMarked ? (
                      <CheckSquare className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-500" />
                    )}
                    <span>
                      {allSelectableMarked ? 'Batal Tandai Semua' : 'Tandai Semua'} ({markedCount}/{pendingCount})
                    </span>
                  </button>

                  {markedCount > 0 && (
                    <button
                      type="button"
                      onClick={handleRemoveSelected}
                      disabled={isProcessing}
                      className="inline-flex items-center gap-1 text-red-700 hover:text-red-800 font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Ditandai</span>
                    </button>
                  )}
                </div>
              )}

              <div className="border border-emerald-500/35 rounded-xl divide-y divide-emerald-500/25 overflow-hidden">
                {queue.map((item) => {
                  const savings =
                    item.encryptedSize !== undefined
                      ? calcSavingsPercent(item.file.size, item.encryptedSize)
                      : null;
                  const canToggle = !isProcessing && (item.stage === 'antre' || item.stage === 'gagal');

                  return (
                    <div
                      key={item.localId}
                      onClick={() => {
                        if (canToggle) toggleSelectItem(item.localId);
                      }}
                      className={`p-3.5 transition-colors ${
                        item.selected && canToggle
                          ? 'bg-emerald-50/95'
                          : 'bg-white/90'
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
                              {item.file.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-600 font-mono tabular-nums mt-0.5">
                              <span>Asli: {formatBytes(item.file.size)}</span>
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
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 text-xs font-medium">
                          {item.stage === 'antre' && (
                            <span className={item.selected ? 'text-emerald-800 font-semibold' : 'text-slate-500'}>
                              {item.selected ? 'Ditandai' : 'Tidak ditandai'}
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
                              Masuk Drive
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

                      {item.stage !== 'antre' && (
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-200 ${
                              item.stage === 'gagal'
                                ? 'bg-red-500'
                                : item.stage === 'offline_queued'
                                ? 'bg-amber-500'
                                : item.stage === 'selesai'
                                ? 'bg-emerald-600'
                                : 'bg-blue-600'
                            }`}
                            style={{ width: `${item.progress}%` }}
                          />
                        </div>
                      )}

                      {item.error && (
                        <p className="text-xs text-red-700 mt-2">{item.error}</p>
                      )}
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
              onClick={() => {
                if (!isProcessing) {
                  setQueue([]);
                  setGlobalError(null);
                  onClose();
                }
              }}
              disabled={isProcessing}
              className="px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary cursor-pointer disabled:opacity-50"
            >
              {doneCount > 0 && pendingCount === 0 ? 'Selesai' : 'Tutup'}
            </button>
            {pendingCount > 0 && (
              <button
                type="button"
                onClick={() => void handleStartUpload()}
                disabled={isProcessing}
                className="px-4 py-2 text-xs sm:text-sm font-bold rounded-xl vault-btn-save transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isProcessing
                  ? 'Mengunggah...'
                  : !accessToken && !driveRemembered
                  ? `Hubungkan & Unggah (${markedCount > 0 ? markedCount : pendingCount})`
                  : !accessToken
                  ? `Aktifkan & Unggah (${markedCount > 0 ? markedCount : pendingCount})`
                  : `Unggah Sekaligus (${markedCount > 0 ? markedCount : pendingCount})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
