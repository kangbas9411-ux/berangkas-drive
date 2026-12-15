import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  bytesToBase64,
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
import {
  cacheEncryptedContainer,
  enqueueOfflineUpload,
  loadPersistedUploadTasks,
  PersistedUploadTask,
  removePersistedUploadTask,
  savePersistedUploadTask,
  Vlt2ResumeCheckpoint,
} from '../lib/offlineVaultStore';
import { generateEncryptedMediaThumbnail } from '../lib/mediaThumbnail';
import { createVaultFileRecord } from '../lib/vaultFirestore';
import { inferCategory } from '../lib/formatters';
import {
  generateSafeId,
  inferCardIdFromFile,
  VAULT_LIMITS,
} from '../types/vault';

const LARGE_STREAMING_THRESHOLD_BYTES = 16 * 1024 * 1024; // > 16 MiB uses chunked streaming VLT2
const MAX_OFFLINE_QUEUE_BYTES = 20 * 1024 * 1024; // > 20 MiB requires online upload to avoid mobile OOM
const SMALL_CLOUD_THRESHOLD_BYTES = 450 * 1024; // <= 450 KiB fits comfortably inside Firestore Brankas Cloud

export type UploadTaskItem = PersistedUploadTask;

interface UsePersistentUploadManagerParams {
  ownerUid: string;
  ownerEmail: string;
  passphrase: string | null;
  accessToken: string | null;
  cachedFolderId: string;
  onFolderResolved: (folderId: string) => void;
  onRequestUnlock: () => void;
  onRequestDriveAuth: () => Promise<string | null>;
  onClearDriveError?: () => void;
}

export function usePersistentUploadManager({
  ownerUid,
  ownerEmail,
  passphrase,
  accessToken,
  cachedFolderId,
  onFolderResolved,
  onRequestUnlock,
  onRequestDriveAuth,
  onClearDriveError,
}: UsePersistentUploadManagerParams) {
  const [queue, setQueue] = useState<UploadTaskItem[]>([]);
  const queueRef = useRef<UploadTaskItem[]>([]);
  queueRef.current = queue;

  const isProcessingRef = useRef(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isConnectingDrive, setIsConnectingDrive] = useState(false);
  const [autoUpload, setAutoUpload] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [hydratedOwnerUid, setHydratedOwnerUid] = useState<string>('');
  const [restoredCount, setRestoredCount] = useState(0);

  // Hydrate unfinished tasks from IndexedDB whenever active ownerUid logs in / reopens app
  useEffect(() => {
    let cancelled = false;
    if (!ownerUid) {
      setQueue([]);
      setHydratedOwnerUid('');
      setRestoredCount(0);
      return;
    }

    void loadPersistedUploadTasks(ownerUid).then((stored) => {
      if (cancelled) return;
      const activeTasks: UploadTaskItem[] = [];
      for (const task of stored) {
        if (task.stage === 'selesai' || task.stage === 'offline_queued') {
          void removePersistedUploadTask(task.localId);
          continue;
        }
        const wasInterrupted =
          task.stage === 'kompresi' || task.stage === 'enkripsi' || task.stage === 'unggah';
        const resumePct = task.resumeCheckpoint
          ? Math.min(
              95,
              Math.round(
                (task.resumeCheckpoint.uploadedOffset /
                  Math.max(1, task.resumeCheckpoint.totalEncryptedSize)) *
                  100
              )
            )
          : 0;

        if (!task.file) {
          const brokenTask: UploadTaskItem = {
            ...task,
            stage: 'gagal',
            selected: true,
            error:
              'Akses file dari perangkat dilepas setelah aplikasi ditutup. Hapus item ini lalu pilih ulang file.',
          };
          activeTasks.push(brokenTask);
          void savePersistedUploadTask(brokenTask);
        } else {
          const normalized: UploadTaskItem = {
            ...task,
            stage: wasInterrupted ? 'antre' : task.stage,
            selected: true,
            progress: wasInterrupted ? resumePct : task.progress,
            error: wasInterrupted ? undefined : task.error,
          };
          activeTasks.push(normalized);
          if (wasInterrupted) {
            void savePersistedUploadTask(normalized);
          }
        }
      }

      setQueue((prev) => {
        const existingIds = new Set(activeTasks.map((t) => t.localId));
        const extraMemory = prev.filter((p) => p.ownerUid === ownerUid && !existingIds.has(p.localId));
        return [...activeTasks, ...extraMemory];
      });
      setRestoredCount(activeTasks.filter((t) => t.stage === 'antre' || t.stage === 'gagal').length);
      setHydratedOwnerUid(ownerUid);
    });

    return () => {
      cancelled = true;
    };
  }, [ownerUid]);

  // Warn user if closing browser tab while active encryption/upload is still running
  useEffect(() => {
    if (typeof window === 'undefined' || !isProcessing) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isProcessing]);

  const updateItem = useCallback(
    (localId: string, patch: Partial<UploadTaskItem>, persist = false) => {
      setQueue((prev) =>
        prev.map((item) => {
          if (item.localId !== localId) return item;
          const keys = Object.keys(patch) as Array<keyof UploadTaskItem>;
          if (keys.length === 1 && keys[0] === 'progress' && item.progress === patch.progress) {
            return item;
          }
          const updated = { ...item, ...patch };
          if (persist) {
            void savePersistedUploadTask(updated);
          }
          return updated;
        })
      );
    },
    []
  );

  const executeUploadBatch = useCallback(
    async (itemsToProcess: UploadTaskItem[], initialToken: string | null) => {
      if (!passphrase || !ownerUid || itemsToProcess.length === 0) return;
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      let token = initialToken;
      let folderResolutionError: string | null = null;
      let wakeLockSentinel: { release: () => Promise<void> } | null = null;
      try {
        const navWithWakeLock = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (navWithWakeLock.wakeLock) {
          wakeLockSentinel = await navWithWakeLock.wakeLock.request('screen');
        }
      } catch {
        // Wake Lock is optional
      }

      try {
        let folderId = cachedFolderId && cachedFolderId !== 'firestore_cloud' ? cachedFolderId : '';
        if (online && token) {
          try {
            folderId = await ensureVaultFolder(token, folderId || undefined);
          } catch (err) {
            if (err instanceof DriveAuthExpiredError) {
              const refreshed = await onRequestDriveAuth();
              if (refreshed) {
                token = refreshed;
                try {
                  folderId = await ensureVaultFolder(token, folderId || undefined);
                } catch (innerErr) {
                  folderResolutionError =
                    innerErr instanceof Error
                      ? innerErr.message
                      : 'Gagal mengakses folder BrankasDrive di Google Drive.';
                  token = null;
                }
              } else {
                folderResolutionError =
                  'Sesi Google Drive berakhir; file kecil tetap dialihkan ke Brankas Cloud.';
                token = null;
              }
            } else {
              folderResolutionError =
                err instanceof Error
                  ? err.message
                  : 'Gagal mengakses folder BrankasDrive di Google Drive.';
              token = null;
            }
          }

          if (folderId && folderId !== cachedFolderId) {
            onFolderResolved(folderId);
          }
        }

        const commitSmallCloudRecord = async (params: {
          fileId: string;
          cardId: string;
          driveFileName: string;
          originalName: string;
          mimeType: string;
          originalSize: number;
          compressedSize: number;
          encryptedSize: number;
          compressionAlgo: 'gzip' | 'none';
          sha256: string;
          inlineCiphertext: string;
          encryptedThumb?: string;
        }) => {
          const writePromise = createVaultFileRecord({
            fileId: params.fileId,
            ownerUid,
            ownerEmail,
            cardId: params.cardId,
            entryKind: 'file',
            driveFileId: 'firestore_inline',
            driveFileName: params.driveFileName,
            driveFolderId: 'firestore_cloud',
            originalName: params.originalName,
            mimeType: params.mimeType,
            category: inferCategory(params.originalName, params.mimeType),
            originalSize: params.originalSize,
            compressedSize: params.compressedSize,
            encryptedSize: params.encryptedSize,
            compressionAlgo: params.compressionAlgo,
            encryptionAlgo: 'AES-256-GCM',
            sha256: params.sha256,
            storageProvider: 'firestore',
            inlineCiphertext: params.inlineCiphertext,
            encryptedThumb: params.encryptedThumb,
          });
          if (online) {
            await writePromise;
          } else {
            await Promise.race([
              writePromise,
              new Promise<void>((resolve) => setTimeout(resolve, 350)),
            ]);
          }
        };

        const processSingleItem = async (item: UploadTaskItem) => {
          const sourceFile = item.file;
          if (!sourceFile) {
            updateItem(
              item.localId,
              {
                stage: 'gagal',
                error:
                  'File tidak tersedia lagi setelah aplikasi ditutup. Pilih ulang file ini untuk mengunggah.',
              },
              true
            );
            return;
          }

          try {
            const safeOriginalName = (sourceFile.name || item.fileName || 'file-tanpa-nama').slice(
              0,
              VAULT_LIMITS.maxFileNameLength
            );
            const safeMimeType = (
              sourceFile.type ||
              item.fileType ||
              'application/octet-stream'
            ).slice(0, VAULT_LIMITS.maxMimeTypeLength);
            const resolvedCardId =
              item.targetCardId || inferCardIdFromFile(safeOriginalName, safeMimeType);

            const stableFileId = item.resumeCheckpoint?.fileId || generateSafeId('vlt');
            const driveFileName = item.resumeCheckpoint?.driveFileName || `${stableFileId}.vlt`;
            const encryptedThumb = await generateEncryptedMediaThumbnail(
              sourceFile,
              safeMimeType,
              safeOriginalName,
              passphrase
            );

            // Large file path (> 16 MiB): stream chunked VLT2 encryption + Drive Resumable Upload + Checkpoint
            if (sourceFile.size > LARGE_STREAMING_THRESHOLD_BYTES) {
              if (!online || !token || !folderId) {
                throw new Error(
                  folderResolutionError ||
                    'File di atas 16 MB memerlukan koneksi internet & sesi Google Drive aktif.'
                );
              }

              updateItem(item.localId, {
                stage: 'enkripsi',
                progress: item.resumeCheckpoint
                  ? Math.min(
                      95,
                      5 +
                        Math.round(
                          (item.resumeCheckpoint.uploadedOffset /
                            Math.max(1, item.resumeCheckpoint.totalEncryptedSize)) *
                            90
                        )
                    )
                  : 5,
                compressedSize: sourceFile.size,
                compressionAlgo: 'none',
                error: undefined,
              });
              await yieldToUi();

              const handleCheckpoint = (cp: Vlt2ResumeCheckpoint) => {
                updateItem(item.localId, { resumeCheckpoint: cp }, true);
              };

              const runStreaming = async (activeToken: string, activeFolderId: string) =>
                uploadStreamingVlt2ToDrive({
                  accessToken: activeToken,
                  folderId: activeFolderId,
                  driveFileName,
                  file: sourceFile,
                  passphrase,
                  fileId: stableFileId,
                  checkpoint: item.resumeCheckpoint,
                  onCheckpoint: handleCheckpoint,
                  onStage: (stage, encryptedSize) => {
                    updateItem(item.localId, { stage, encryptedSize });
                  },
                  onProgress: (pct) => {
                    updateItem(item.localId, { progress: pct });
                  },
                });

              let streamed;
              try {
                streamed = await runStreaming(token, folderId);
              } catch (err) {
                if (err instanceof DriveAuthExpiredError) {
                  const refreshed = await onRequestDriveAuth();
                  if (!refreshed) throw err;
                  token = refreshed;
                  folderId = await ensureVaultFolder(
                    token,
                    folderId || cachedFolderId || undefined
                  );
                  streamed = await runStreaming(token, folderId);
                } else {
                  throw err;
                }
              }

              await createVaultFileRecord({
                fileId: stableFileId,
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
                originalSize: sourceFile.size,
                compressedSize: sourceFile.size,
                encryptedSize: streamed.encryptedSize,
                compressionAlgo: 'none',
                encryptionAlgo: 'AES-256-GCM',
                sha256: streamed.sha256,
                storageProvider: 'drive',
                encryptedThumb,
              });

              updateItem(item.localId, {
                stage: 'selesai',
                progress: 100,
                encryptedSize: streamed.encryptedSize,
                selected: false,
                resumeCheckpoint: undefined,
              });
              void removePersistedUploadTask(item.localId);
              return;
            }

            // Standard file path (<= 16 MiB): lossless compression + VLT1 AES-256-GCM
            updateItem(item.localId, { stage: 'kompresi', progress: 15, error: undefined });
            await yieldToUi();

            let buffer: ArrayBuffer | null;
            try {
              buffer = await sourceFile.arrayBuffer();
            } catch {
              throw new Error(
                'Izin baca file dari perangkat terputus. Pilih ulang file ini untuk melanjutkan unggahan.'
              );
            }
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

            const encryptedContainer = await encryptVaultContainer(
              compressedPayload,
              algo,
              passphrase
            );
            buffer = null;
            originalBytes = null;

            if (encryptedContainer.byteLength <= MAX_OFFLINE_QUEUE_BYTES) {
              await cacheEncryptedContainer(stableFileId, encryptedContainer);
            }

            const inlineBase64 =
              encryptedContainer.byteLength <= 560 * 1024
                ? bytesToBase64(encryptedContainer)
                : '';
            const canStoreInFirestore =
              Boolean(inlineBase64) &&
              inlineBase64.length <= VAULT_LIMITS.maxInlineCiphertextLength;

            // If offline or Drive token unavailable:
            // 1. Small files (<= ~540 KB encrypted) save immediately to Brankas Cloud (Firestore)!
            // 2. Medium files (<= 20 MB) save cleanly to local offline sync queue!
            if (!online || !token || !folderId) {
              if (canStoreInFirestore) {
                updateItem(item.localId, {
                  stage: 'unggah',
                  progress: 75,
                  encryptedSize: encryptedContainer.byteLength,
                });
                await commitSmallCloudRecord({
                  fileId: stableFileId,
                  cardId: resolvedCardId,
                  driveFileName,
                  originalName: safeOriginalName,
                  mimeType: safeMimeType,
                  originalSize,
                  compressedSize,
                  encryptedSize: encryptedContainer.byteLength,
                  compressionAlgo: algo,
                  sha256,
                  inlineCiphertext: inlineBase64,
                  encryptedThumb,
                });
                updateItem(item.localId, { stage: 'selesai', progress: 100, selected: false });
                void removePersistedUploadTask(item.localId);
                return;
              }

              if (encryptedContainer.byteLength > MAX_OFFLINE_QUEUE_BYTES) {
                throw new Error(
                  'Ukuran file melebihi batas antrean offline (20 MB). Hubungkan internet untuk mengunggah langsung.'
                );
              }

              await enqueueOfflineUpload({
                fileId: stableFileId,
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
                encryptedThumb,
                encryptedBytes: encryptedContainer,
                createdAtMs: Date.now(),
              });

              updateItem(item.localId, {
                stage: 'offline_queued',
                progress: 100,
                encryptedSize: encryptedContainer.byteLength,
                selected: false,
              });
              void removePersistedUploadTask(item.localId);
              return;
            }

            updateItem(item.localId, {
              stage: 'unggah',
              progress: 55,
              encryptedSize: encryptedContainer.byteLength,
            });

            let uploaded: { id: string; name: string; size: number } | null = null;
            let driveUploadError: unknown = null;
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
                if (refreshed) {
                  token = refreshed;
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
                  } catch (retryErr) {
                    driveUploadError = retryErr;
                  }
                } else {
                  driveUploadError = err;
                }
              } else {
                driveUploadError = err;
              }
            }

            // If Drive upload failed for a small file, fall back seamlessly to Brankas Cloud (Firestore)!
            if (!uploaded) {
              if (canStoreInFirestore) {
                await commitSmallCloudRecord({
                  fileId: stableFileId,
                  cardId: resolvedCardId,
                  driveFileName,
                  originalName: safeOriginalName,
                  mimeType: safeMimeType,
                  originalSize,
                  compressedSize,
                  encryptedSize: encryptedContainer.byteLength,
                  compressionAlgo: algo,
                  sha256,
                  inlineCiphertext: inlineBase64,
                  encryptedThumb,
                });
                updateItem(item.localId, { stage: 'selesai', progress: 100, selected: false });
                void removePersistedUploadTask(item.localId);
                return;
              }

              // For medium files (<= 20 MB) if network/session failed, queue offline safely instead of losing it
              if (encryptedContainer.byteLength <= MAX_OFFLINE_QUEUE_BYTES) {
                await enqueueOfflineUpload({
                  fileId: stableFileId,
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
                  encryptedThumb,
                  encryptedBytes: encryptedContainer,
                  createdAtMs: Date.now(),
                });
                updateItem(item.localId, {
                  stage: 'offline_queued',
                  progress: 100,
                  encryptedSize: encryptedContainer.byteLength,
                  selected: false,
                });
                void removePersistedUploadTask(item.localId);
                return;
              }

              throw driveUploadError instanceof Error
                ? driveUploadError
                : new Error('Gagal mengunggah ke Google Drive.');
            }

            await createVaultFileRecord({
              fileId: stableFileId,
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
              storageProvider: canStoreInFirestore ? 'both' : 'drive',
              inlineCiphertext: canStoreInFirestore ? inlineBase64 : undefined,
              encryptedThumb,
            });

            updateItem(item.localId, { stage: 'selesai', progress: 100, selected: false });
            void removePersistedUploadTask(item.localId);
          } catch (fileErr) {
            updateItem(
              item.localId,
              {
                stage: 'gagal',
                error:
                  fileErr instanceof Error
                    ? fileErr.message
                    : 'Gagal memproses atau mengunggah file.',
              },
              true
            );
          }
        };

        const hasMediumInMemoryFile = itemsToProcess.some(
          (it) => it.fileSize > 5 * 1024 * 1024 && it.fileSize <= LARGE_STREAMING_THRESHOLD_BYTES
        );
        const concurrency = hasMediumInMemoryFile ? 1 : 2;

        let cursor = 0;
        const workers = Array.from(
          { length: Math.min(concurrency, itemsToProcess.length) },
          async () => {
            while (cursor < itemsToProcess.length) {
              const nextIdx = cursor++;
              const target = itemsToProcess[nextIdx];
              if (target) {
                await processSingleItem(target);
                await yieldToUi();
              }
            }
          }
        );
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
      updateItem,
    ]
  );

  // Automatic background upload mode whenever active queue items are waiting & session is ready.
  // Small files (<= 450 KiB) can auto-save straight to Brankas Cloud even without an active Drive token!
  useEffect(() => {
    if (
      !ownerUid ||
      hydratedOwnerUid !== ownerUid ||
      !autoUpload ||
      !passphrase ||
      isProcessingRef.current
    ) {
      return;
    }
    const readyItems = queue.filter(
      (q) =>
        q.stage === 'antre' &&
        q.selected &&
        (Boolean(accessToken) || q.fileSize <= SMALL_CLOUD_THRESHOLD_BYTES)
    );
    if (readyItems.length === 0) return;

    isProcessingRef.current = true;
    setIsProcessing(true);
    setGlobalError(null);

    void executeUploadBatch(readyItems, accessToken)
      .catch((err) => {
        setGlobalError(err instanceof Error ? err.message : 'Gagal mengunggah otomatis.');
      })
      .finally(() => {
        isProcessingRef.current = false;
        setIsProcessing(false);
        setRestoredCount(0);
      });
  }, [ownerUid, hydratedOwnerUid, autoUpload, passphrase, accessToken, queue, executeUploadBatch]);

  const addFiles = useCallback(
    (files: FileList | null, targetCardId: string | null) => {
      if (!files || files.length === 0 || !ownerUid) return;
      setGlobalError(null);
      onClearDriveError?.();
      const now = Date.now();
      const nextItems: UploadTaskItem[] = Array.from(files).map((file, idx) => {
        const task: UploadTaskItem = {
          localId: generateSafeId('q'),
          ownerUid,
          targetCardId,
          file,
          fileName: file.name || 'file-tanpa-nama',
          fileSize: file.size,
          fileType: file.type || 'application/octet-stream',
          selected: true,
          stage: 'antre',
          progress: 0,
          createdAtMs: now + idx,
        };
        void savePersistedUploadTask(task);
        return task;
      });
      setQueue((prev) => [...prev, ...nextItems]);
    },
    [onClearDriveError, ownerUid]
  );

  const toggleSelectItem = useCallback((localId: string) => {
    if (isProcessingRef.current) return;
    setQueue((prev) =>
      prev.map((item) => {
        if (item.localId === localId && (item.stage === 'antre' || item.stage === 'gagal')) {
          const updated = { ...item, selected: !item.selected };
          void savePersistedUploadTask(updated);
          return updated;
        }
        return item;
      })
    );
  }, []);

  const selectableItems = useMemo(
    () => queue.filter((q) => q.stage === 'antre' || q.stage === 'gagal'),
    [queue]
  );
  const selectedPendingItems = useMemo(
    () => selectableItems.filter((q) => q.selected),
    [selectableItems]
  );
  const allSelectableMarked =
    selectableItems.length > 0 && selectedPendingItems.length === selectableItems.length;

  const toggleSelectAll = useCallback(() => {
    if (isProcessingRef.current || selectableItems.length === 0) return;
    const nextValue = !allSelectableMarked;
    setQueue((prev) =>
      prev.map((item) => {
        if (item.stage === 'antre' || item.stage === 'gagal') {
          const updated = { ...item, selected: nextValue };
          void savePersistedUploadTask(updated);
          return updated;
        }
        return item;
      })
    );
  }, [allSelectableMarked, selectableItems.length]);

  const removeSelected = useCallback(() => {
    if (isProcessingRef.current) return;
    setQueue((prev) => {
      const kept: UploadTaskItem[] = [];
      for (const item of prev) {
        if (item.selected && (item.stage === 'antre' || item.stage === 'gagal')) {
          void removePersistedUploadTask(item.localId);
        } else {
          kept.push(item);
        }
      }
      return kept;
    });
  }, []);

  const clearFinished = useCallback(() => {
    setQueue((prev) =>
      prev.filter((item) => {
        const isDone = item.stage === 'selesai' || item.stage === 'offline_queued';
        if (isDone) {
          void removePersistedUploadTask(item.localId);
          return false;
        }
        return true;
      })
    );
    setGlobalError(null);
  }, []);

  const connectDriveNow = useCallback(async () => {
    setGlobalError(null);
    onClearDriveError?.();
    setIsConnectingDrive(true);
    try {
      const token = await onRequestDriveAuth();
      if (!token) {
        setGlobalError('Izin akses Google Drive diperlukan untuk file besar (> 450 KB) di Drive.');
      }
    } finally {
      setIsConnectingDrive(false);
    }
  }, [onClearDriveError, onRequestDriveAuth]);

  const startUpload = useCallback(async () => {
    if (isProcessingRef.current) return;
    setGlobalError(null);
    onClearDriveError?.();

    if (!passphrase) {
      onRequestUnlock();
      return;
    }

    const currentSelectable = queueRef.current.filter(
      (q) => q.stage === 'antre' || q.stage === 'gagal'
    );
    const currentMarked = currentSelectable.filter((q) => q.selected);
    const targets = currentMarked.length > 0 ? currentMarked : currentSelectable;
    if (targets.length === 0) return;

    setQueue((prev) =>
      prev.map((item) =>
        targets.some((t) => t.localId === item.localId) && item.stage === 'gagal'
          ? { ...item, stage: 'antre', error: undefined }
          : item
      )
    );

    isProcessingRef.current = true;
    setIsProcessing(true);

    try {
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      let token = accessToken;
      const needsDriveForLarge = targets.some((t) => t.fileSize > SMALL_CLOUD_THRESHOLD_BYTES);

      if (isOnline && !token && needsDriveForLarge) {
        token = await onRequestDriveAuth();
        // Even if Drive auth wasn't granted, continue executing batch so small files (<= 450 KB)
        // save to Brankas Cloud (Firestore) and medium files (<= 20 MB) queue safely offline!
      }

      await executeUploadBatch(targets, token);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Gagal memulai proses unggahan.');
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
      setRestoredCount(0);
    }
  }, [accessToken, executeUploadBatch, onClearDriveError, onRequestDriveAuth, onRequestUnlock, passphrase]);

  const summary = useMemo(() => {
    const total = queue.length;
    const doneCount = queue.filter(
      (q) => q.stage === 'selesai' || q.stage === 'offline_queued'
    ).length;
    const pendingCount = selectableItems.length;
    const activeCount = queue.filter(
      (q) => q.stage === 'kompresi' || q.stage === 'enkripsi' || q.stage === 'unggah'
    ).length;
    const avgProgress =
      total > 0
        ? Math.round(
            queue.reduce((acc, item) => acc + (item.stage === 'selesai' ? 100 : item.progress), 0) /
              total
          )
        : 0;
    const hasResumableCheckpoint = queue.some((q) => Boolean(q.resumeCheckpoint));
    return {
      total,
      doneCount,
      pendingCount,
      markedCount: selectedPendingItems.length,
      activeCount,
      avgProgress,
      hasResumableCheckpoint,
    };
  }, [queue, selectableItems.length, selectedPendingItems.length]);

  return {
    queue,
    isProcessing,
    isConnectingDrive,
    autoUpload,
    setAutoUpload,
    globalError,
    setGlobalError,
    restoredCount,
    selectableItems,
    selectedPendingItems,
    allSelectableMarked,
    summary,
    addFiles,
    toggleSelectItem,
    toggleSelectAll,
    removeSelected,
    clearFinished,
    connectDriveNow,
    startUpload,
  };
}
