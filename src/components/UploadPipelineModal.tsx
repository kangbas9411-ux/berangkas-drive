import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  HardDrive,
  Loader2,
  Lock,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  compressLossless,
  computeSha256Hex,
  encryptVaultContainer,
} from '../lib/cryptoVault';
import {
  DriveAuthExpiredError,
  ensureVaultFolder,
  uploadEncryptedBlobToDrive,
} from '../lib/driveClient';
import { createVaultFileRecord } from '../lib/vaultFirestore';
import { calcSavingsPercent, formatBytes, inferCategory } from '../lib/formatters';
import { generateSafeId, inferCardIdFromFile, VAULT_LIMITS } from '../types/vault';

interface QueuedFileItem {
  localId: string;
  file: File;
  stage: 'antre' | 'kompresi' | 'enkripsi' | 'unggah' | 'selesai' | 'gagal';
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
  cachedFolderId,
  onFolderResolved,
  onRequestUnlock,
  onRequestDriveAuth,
  driveError,
  onClearDriveError,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isProcessingRef = useRef(false);
  const [queue, setQueue] = useState<QueuedFileItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isConnectingDrive, setIsConnectingDrive] = useState(false);
  const [autoUpload, setAutoUpload] = useState(true);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const updateItem = useCallback((localId: string, patch: Partial<QueuedFileItem>) => {
    setQueue((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
    );
  }, []);

  const executeUploadBatch = useCallback(
    async (itemsToProcess: QueuedFileItem[], initialToken: string) => {
      if (!passphrase || itemsToProcess.length === 0) return;
      let token = initialToken;

      let folderId: string;
      try {
        folderId = await ensureVaultFolder(token, cachedFolderId || undefined);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          const refreshed = await onRequestDriveAuth();
          if (!refreshed) throw err;
          token = refreshed;
          folderId = await ensureVaultFolder(token, cachedFolderId || undefined);
        } else {
          throw err;
        }
      }

      if (folderId && folderId !== cachedFolderId) {
        onFolderResolved(folderId);
      }

      for (const item of itemsToProcess) {
        try {
          updateItem(item.localId, { stage: 'kompresi', progress: 15, error: undefined });
          const buffer = await item.file.arrayBuffer();
          const originalBytes = new Uint8Array(buffer);
          const sha256 = await computeSha256Hex(originalBytes);
          const { payload: compressedPayload, algo } = compressLossless(originalBytes);

          updateItem(item.localId, {
            stage: 'enkripsi',
            progress: 35,
            compressedSize: compressedPayload.byteLength,
            compressionAlgo: algo,
          });

          const encryptedContainer = await encryptVaultContainer(compressedPayload, algo, passphrase);
          updateItem(item.localId, {
            stage: 'unggah',
            progress: 45,
            encryptedSize: encryptedContainer.byteLength,
          });

          const fileId = generateSafeId('vlt');
          const driveFileName = `${fileId}.vlt`;

          let uploaded;
          try {
            uploaded = await uploadEncryptedBlobToDrive(
              token,
              folderId,
              driveFileName,
              encryptedContainer,
              (pct) => {
                updateItem(item.localId, { progress: 45 + Math.round(pct * 0.45) });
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
                  updateItem(item.localId, { progress: 45 + Math.round(pct * 0.45) });
                }
              );
            } else {
              throw err;
            }
          }

          const safeOriginalName = (item.file.name || 'file-tanpa-nama').slice(
            0,
            VAULT_LIMITS.maxFileNameLength
          );
          const safeMimeType = (item.file.type || 'application/octet-stream').slice(
            0,
            VAULT_LIMITS.maxMimeTypeLength
          );
          const resolvedCardId = targetCardId || inferCardIdFromFile(safeOriginalName, safeMimeType);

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
            originalSize: originalBytes.byteLength,
            compressedSize: compressedPayload.byteLength,
            encryptedSize: encryptedContainer.byteLength,
            compressionAlgo: algo,
            encryptionAlgo: 'AES-256-GCM',
            sha256,
          });

          updateItem(item.localId, { stage: 'selesai', progress: 100 });
        } catch (fileErr) {
          updateItem(item.localId, {
            stage: 'gagal',
            error:
              fileErr instanceof Error ? fileErr.message : 'Gagal memproses atau mengunggah file.',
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

  // Automatic upload: as soon as files are queued AND Drive + Passphrase are ready, upload directly into Drive
  useEffect(() => {
    if (!open || !autoUpload || !passphrase || !accessToken || isProcessingRef.current) return;
    const readyItems = queue.filter((q) => q.stage === 'antre');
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
  }, [open, autoUpload, passphrase, accessToken, queue, isProcessing, executeUploadBatch]);

  if (!open) return null;

  const addFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setGlobalError(null);
    onClearDriveError?.();
    const nextItems: QueuedFileItem[] = Array.from(files).map((file) => ({
      localId: generateSafeId('q'),
      file,
      stage: 'antre',
      progress: 0,
    }));
    setQueue((prev) => [...prev, ...nextItems]);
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

    const pendingItems = queue.filter((q) => q.stage === 'antre' || q.stage === 'gagal');
    if (pendingItems.length === 0) return;

    isProcessingRef.current = true;
    setIsProcessing(true);

    try {
      let token = accessToken;
      if (!token) {
        token = await onRequestDriveAuth();
        if (!token) {
          setGlobalError('Izin akses Google Drive diperlukan untuk menyimpan file ke Drive.');
          return;
        }
      }

      await executeUploadBatch(pendingItems, token);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Gagal memulai proses unggahan.');
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  };

  const pendingCount = queue.filter((q) => q.stage === 'antre' || q.stage === 'gagal').length;
  const doneCount = queue.filter((q) => q.stage === 'selesai').length;
  const displayedError = (!accessToken ? driveError : null) || globalError;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="w-full max-w-[360px] sm:max-w-lg vault-popup-green rounded-2xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="upload-modal-title"
              className="font-display text-base sm:text-lg font-bold text-slate-900 truncate"
            >
              Unggah ke Drive {targetCardName ? `· ${targetCardName}` : ''}
            </h2>
            <p className="text-xs text-emerald-900/80 mt-0.5">
              File dikompresi lossless &amp; dienkripsi AES-256-GCM sebelum masuk Drive.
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
          {accessToken ? (
            <div className="px-3.5 py-2.5 rounded-xl bg-white/85 border border-emerald-600/45 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-emerald-950 truncate">
                    Google Drive Terhubung
                  </p>
                  <p className="text-[11px] text-slate-700">
                    {autoUpload
                      ? 'File yang dipilih langsung otomatis masuk ke Drive.'
                      : 'Pilih file lalu tekan tombol Unggah.'}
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
                    Google Drive Belum Terhubung
                  </p>
                  <p className="text-[11px] text-slate-700 leading-snug">
                    Klik Hubungkan Drive sekali agar file langsung masuk otomatis ke Drive.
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
            <div className="w-9 h-9 rounded-xl bg-emerald-100 border border-emerald-400/60 flex items-center justify-center text-emerald-700 mx-auto mb-2.5">
              <FileUp className="w-4 h-4" />
            </div>
            <p className="text-sm font-semibold text-slate-900 mb-1">
              Seret file ke sini atau pilih dari perangkat
            </p>
            <p className="text-xs text-slate-600 mb-3.5">
              {accessToken && autoUpload
                ? 'Langsung dikompresi, dienkripsi, dan otomatis masuk Google Drive'
                : 'Disimpan sebagai kontainer .vlt terenkripsi di Google Drive'}
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessing}
              className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary transition-colors cursor-pointer disabled:opacity-50"
            >
              Pilih File
            </button>
          </div>

          {displayedError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{displayedError}</span>
            </div>
          )}

          {queue.length > 0 && (
            <div className="border border-emerald-500/35 rounded-xl divide-y divide-emerald-500/25 overflow-hidden">
              {queue.map((item) => {
                const savings =
                  item.encryptedSize !== undefined
                    ? calcSavingsPercent(item.file.size, item.encryptedSize)
                    : null;

                return (
                  <div key={item.localId} className="p-3.5 bg-white/90">
                    <div className="flex items-center justify-between gap-3 mb-2">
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

                      <div className="flex items-center gap-1.5 shrink-0 text-xs font-medium">
                        {item.stage === 'antre' && (
                          <span className="text-slate-600">
                            {accessToken ? 'Menunggu giliran...' : 'Siap diunggah'}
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
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-emerald-950 font-mono tabular-nums">
            {doneCount} selesai · {pendingCount} antre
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
                  : !accessToken
                  ? `Hubungkan & Unggah (${pendingCount})`
                  : `Unggah (${pendingCount})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
