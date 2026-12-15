import React, { useEffect, useState } from 'react';
import { Cloud, Code2, Eraser, FileLock2, Globe, Loader2, X } from 'lucide-react';
import {
  bytesToBase64,
  compressLossless,
  computeSha256Hex,
  encryptVaultContainer,
} from '../lib/cryptoVault';
import {
  ensureVaultFolder,
  uploadEncryptedBlobToDrive,
} from '../lib/driveClient';
import { createVaultFileRecord } from '../lib/vaultFirestore';
import {
  cacheEncryptedContainer,
  enqueueOfflineUpload,
} from '../lib/offlineVaultStore';
import {
  EntryKind,
  generateSafeId,
  VAULT_LIMITS,
  VaultStorageProvider,
} from '../types/vault';

interface QuickVaultEntryModalProps {
  open: boolean;
  cardId: string;
  cardName: string;
  defaultKind: 'url' | 'html' | 'note';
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
  onSaved?: (info: {
    fileId: string;
    fileName: string;
    storageProvider: VaultStorageProvider;
  }) => void;
  onClose: () => void;
}

interface QuickEntryDraft {
  kind: 'url' | 'html' | 'note';
  title: string;
  urlValue: string;
  bodyValue: string;
}

function getDraftStorageKey(ownerUid: string, cardId: string): string {
  return `brankas_quick_draft_v1_${ownerUid}_${cardId}`;
}

function readDraft(ownerUid: string, cardId: string): QuickEntryDraft | null {
  if (typeof window === 'undefined' || !ownerUid) return null;
  try {
    const raw = window.localStorage.getItem(getDraftStorageKey(ownerUid, cardId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<QuickEntryDraft>;
    const hasContent = Boolean(
      (parsed.title && parsed.title.trim()) ||
        (parsed.bodyValue && parsed.bodyValue.trim()) ||
        (parsed.urlValue && parsed.urlValue.trim() && parsed.urlValue.trim() !== 'https://')
    );
    if (!hasContent) return null;
    return {
      kind: parsed.kind === 'url' || parsed.kind === 'html' ? parsed.kind : 'note',
      title: typeof parsed.title === 'string' ? parsed.title : '',
      urlValue: typeof parsed.urlValue === 'string' && parsed.urlValue ? parsed.urlValue : 'https://',
      bodyValue: typeof parsed.bodyValue === 'string' ? parsed.bodyValue : '',
    };
  } catch {
    return null;
  }
}

function writeDraft(ownerUid: string, cardId: string, draft: QuickEntryDraft): void {
  if (typeof window === 'undefined' || !ownerUid) return;
  try {
    const hasContent = Boolean(
      draft.title.trim() ||
        draft.bodyValue.trim() ||
        (draft.urlValue.trim() && draft.urlValue.trim() !== 'https://')
    );
    const key = getDraftStorageKey(ownerUid, cardId);
    if (hasContent) {
      window.localStorage.setItem(key, JSON.stringify(draft));
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage quota failure
  }
}

function clearDraft(ownerUid: string, cardId: string): void {
  if (typeof window === 'undefined' || !ownerUid) return;
  try {
    window.localStorage.removeItem(getDraftStorageKey(ownerUid, cardId));
  } catch {
    // ignore
  }
}

export const QuickVaultEntryModal: React.FC<QuickVaultEntryModalProps> = ({
  open,
  cardId,
  cardName,
  defaultKind,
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
  onSaved,
  onClose,
}) => {
  const [kind, setKind] = useState<'url' | 'html' | 'note'>(defaultKind);
  const [title, setTitle] = useState('');
  const [urlValue, setUrlValue] = useState('https://');
  const [bodyValue, setBodyValue] = useState('');
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const saved = readDraft(ownerUid, cardId);
    if (saved) {
      setKind(saved.kind);
      setTitle(saved.title);
      setUrlValue(saved.urlValue);
      setBodyValue(saved.bodyValue);
      setRestoredDraft(true);
    } else {
      setKind(defaultKind);
      setTitle('');
      setUrlValue('https://');
      setBodyValue('');
      setRestoredDraft(false);
    }
    setError(null);
  }, [open, cardId, ownerUid, defaultKind]);

  useEffect(() => {
    if (!open) return;
    writeDraft(ownerUid, cardId, { kind, title, urlValue, bodyValue });
  }, [open, ownerUid, cardId, kind, title, urlValue, bodyValue]);

  if (!open) return null;

  const hasUnsavedInput = Boolean(
    title.trim() ||
      bodyValue.trim() ||
      (urlValue.trim() && urlValue.trim() !== 'https://')
  );

  const handleClearFields = () => {
    clearDraft(ownerUid, cardId);
    setKind(defaultKind);
    setTitle('');
    setUrlValue('https://');
    setBodyValue('');
    setRestoredDraft(false);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!passphrase) {
      onRequestUnlock();
      return;
    }

    if (!title.trim()) {
      setError('Judul item wajib diisi.');
      return;
    }

    if (kind === 'url') {
      try {
        const parsed = new URL(urlValue.trim());
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setError('URL harus diawali dengan https:// atau http://');
          return;
        }
      } catch {
        setError('Format URL tidak valid.');
        return;
      }
    } else if (!bodyValue.trim()) {
      setError(
        kind === 'html'
          ? 'Kode HTML tidak boleh kosong.'
          : 'Isi catatan rahasia tidak boleh kosong.'
      );
      return;
    }

    setIsSaving(true);
    try {
      const encoder = new TextEncoder();
      let rawText: string;
      let fileName: string;
      let mimeType: string;
      const entryKind: EntryKind = kind;

      if (kind === 'url') {
        rawText = JSON.stringify(
          {
            kind: 'url',
            title: title.trim(),
            url: urlValue.trim(),
            note: bodyValue.trim(),
          },
          null,
          2
        );
        fileName = `${title.trim().replace(/[^a-zA-Z0-9_\-. ]/g, '_')}.url.json`.slice(
          0,
          VAULT_LIMITS.maxFileNameLength
        );
        mimeType = 'application/json';
      } else if (kind === 'html') {
        rawText = bodyValue;
        fileName = (title.trim().toLowerCase().endsWith('.html')
          ? title.trim()
          : `${title.trim()}.html`
        ).slice(0, VAULT_LIMITS.maxFileNameLength);
        mimeType = 'text/html';
      } else {
        rawText = bodyValue;
        fileName = (title.trim().toLowerCase().endsWith('.txt')
          ? title.trim()
          : `${title.trim()}.txt`
        ).slice(0, VAULT_LIMITS.maxFileNameLength);
        mimeType = 'text/plain';
      }

      const originalBytes = encoder.encode(rawText);
      const sha256 = await computeSha256Hex(originalBytes);
      const { payload: compressedPayload, algo } = compressLossless(originalBytes);
      const encryptedContainer = await encryptVaultContainer(compressedPayload, algo, passphrase);

      const fileId = generateSafeId('vlt');
      const driveFileName = `${fileId}.vlt`;
      await cacheEncryptedContainer(fileId, encryptedContainer);

      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      const inlineBase64 =
        encryptedContainer.byteLength <= 560 * 1024
          ? bytesToBase64(encryptedContainer)
          : '';
      const fitsInlineFirestore =
        Boolean(inlineBase64) &&
        inlineBase64.length <= VAULT_LIMITS.maxInlineCiphertextLength;

      // Primary resilient path for Notes, URLs, and HTML: save encrypted directly in Brankas Cloud (Firestore),
      // and best-effort mirror to Google Drive if already connected — NEVER blocking on a popup!
      if (fitsInlineFirestore) {
        let storageProvider: VaultStorageProvider = 'firestore';
        let driveFileId = 'firestore_inline';
        let driveFolderId = 'firestore_cloud';

        if (isOnline && accessToken) {
          try {
            const folderId = await ensureVaultFolder(
              accessToken,
              cachedFolderId || undefined
            );
            if (folderId && folderId !== cachedFolderId) {
              onFolderResolved(folderId);
            }
            const uploaded = await uploadEncryptedBlobToDrive(
              accessToken,
              folderId,
              driveFileName,
              encryptedContainer
            );
            storageProvider = 'both';
            driveFileId = uploaded.id;
            driveFolderId = folderId;
          } catch {
            // Silently keep Brankas Cloud (Firestore) storage so saving notes/URL/HTML never fails
          }
        }

        const writePromise = createVaultFileRecord({
          fileId,
          ownerUid,
          ownerEmail,
          cardId,
          entryKind,
          driveFileId,
          driveFileName,
          driveFolderId,
          originalName: fileName,
          mimeType,
          category: 'dokumen',
          originalSize: originalBytes.byteLength,
          compressedSize: compressedPayload.byteLength,
          encryptedSize: encryptedContainer.byteLength,
          compressionAlgo: algo,
          encryptionAlgo: 'AES-256-GCM',
          sha256,
          storageProvider,
          inlineCiphertext: inlineBase64,
        });

        if (isOnline) {
          await writePromise;
        } else {
          // Offline persistentLocalCache commits immediately to local cache & fires onSnapshot;
          // don't block the spinner waiting for remote server ack while offline.
          await Promise.race([
            writePromise,
            new Promise<void>((resolve) => setTimeout(resolve, 350)),
          ]);
        }

        clearDraft(ownerUid, cardId);
        onSaved?.({ fileId, fileName, storageProvider });
        onClose();
        return;
      }

      // Extremely large HTML/text (> ~540 KiB encrypted) uses Google Drive or offline queue
      let token = accessToken;
      if (isOnline && !token) {
        onClearDriveError?.();
        token = await onRequestDriveAuth();
        if (!token) {
          setError(
            driveError ||
              'Data ini melebihi batas Brankas Cloud (540 KB) dan memerlukan Google Drive aktif.'
          );
          return;
        }
      }

      if (!isOnline || !token) {
        await enqueueOfflineUpload({
          fileId,
          ownerUid,
          ownerEmail,
          cardId,
          entryKind,
          driveFileName,
          originalName: fileName,
          mimeType,
          category: 'dokumen',
          originalSize: originalBytes.byteLength,
          compressedSize: compressedPayload.byteLength,
          encryptedSize: encryptedContainer.byteLength,
          compressionAlgo: algo,
          encryptionAlgo: 'AES-256-GCM',
          sha256,
          encryptedBytes: encryptedContainer,
          createdAtMs: Date.now(),
        });
        clearDraft(ownerUid, cardId);
        onClose();
        return;
      }

      const folderId = await ensureVaultFolder(token, cachedFolderId || undefined);
      if (folderId && folderId !== cachedFolderId) {
        onFolderResolved(folderId);
      }

      const uploaded = await uploadEncryptedBlobToDrive(
        token,
        folderId,
        driveFileName,
        encryptedContainer
      );

      await createVaultFileRecord({
        fileId,
        ownerUid,
        ownerEmail,
        cardId,
        entryKind,
        driveFileId: uploaded.id,
        driveFileName: uploaded.name || driveFileName,
        driveFolderId: folderId,
        originalName: fileName,
        mimeType,
        category: 'dokumen',
        originalSize: originalBytes.byteLength,
        compressedSize: compressedPayload.byteLength,
        encryptedSize: encryptedContainer.byteLength,
        compressionAlgo: algo,
        encryptionAlgo: 'AES-256-GCM',
        sha256,
        storageProvider: 'drive',
      });

      clearDraft(ownerUid, cardId);
      onSaved?.({ fileId, fileName, storageProvider: 'drive' });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data terenkripsi.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[88dvh] flex flex-col vault-popup-green rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b vault-popup-green-bar flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              Simpan Data · {cardName}
            </h2>
            <p className="text-[10px] text-emerald-900/80 mt-0.5 flex items-center gap-1">
              <Cloud className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">
                Terenkripsi AES-256-GCM di Brankas Cloud
                {accessToken ? ' + cadangan Google Drive' : ''}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Tutup"
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-900 hover:bg-white/60 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-white/75 border border-emerald-500/35 rounded-xl">
              {(
                [
                  { id: 'url', label: 'URL', icon: <Globe className="w-3.5 h-3.5" /> },
                  { id: 'html', label: 'HTML', icon: <Code2 className="w-3.5 h-3.5" /> },
                  { id: 'note', label: 'Catatan', icon: <FileLock2 className="w-3.5 h-3.5" /> },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKind(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    kind === tab.id
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            {hasUnsavedInput && (
              <button
                type="button"
                onClick={handleClearFields}
                disabled={isSaving}
                title="Bersihkan formulir dan draf"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:text-red-700 bg-white/80 border border-emerald-500/30 rounded-xl cursor-pointer shrink-0"
              >
                <Eraser className="w-3 h-3" />
                <span>Kosongkan</span>
              </button>
            )}
          </div>

          {restoredDraft && (
            <div className="px-2.5 py-1 rounded-lg bg-emerald-100/80 border border-emerald-500/35 text-[10px] text-emerald-950 font-medium">
              Draf sebelumnya dipulihkan agar ketikan Anda tidak hilang.
            </div>
          )}

          <div>
            <label
              htmlFor="entry-title"
              className="block text-xs font-semibold text-slate-800 mb-1"
            >
              {kind === 'url'
                ? 'Nama Tautan'
                : kind === 'html'
                ? 'Nama Dokumen HTML'
                : 'Judul Catatan'}
            </label>
            <input
              id="entry-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === 'url'
                  ? 'Misal: Portal Server Produksi'
                  : kind === 'html'
                  ? 'Misal: landing_backup.html'
                  : 'Misal: Catatan PIN & Pemulihan'
              }
              className="w-full px-3 py-2 text-sm bg-white/95 border border-emerald-600/40 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          {kind === 'url' && (
            <div>
              <label
                htmlFor="entry-url"
                className="block text-xs font-semibold text-slate-800 mb-1"
              >
                Alamat URL
              </label>
              <input
                id="entry-url"
                type="url"
                required
                value={urlValue}
                onChange={(e) => setUrlValue(e.target.value)}
                placeholder="https://contoh.com/rahasia"
                className="w-full px-3 py-2 text-sm font-mono bg-white/95 border border-emerald-600/40 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="entry-body"
              className="block text-xs font-semibold text-slate-800 mb-1"
            >
              {kind === 'url'
                ? 'Catatan Rahasia (opsional)'
                : kind === 'html'
                ? 'Kode HTML'
                : 'Isi Catatan'}
            </label>
            <textarea
              id="entry-body"
              rows={kind === 'url' ? 2 : 5}
              value={bodyValue}
              onChange={(e) => setBodyValue(e.target.value)}
              placeholder={
                kind === 'url'
                  ? 'Tambahkan keterangan atau catatan akses...'
                  : kind === 'html'
                  ? '<!doctype html>\n<html>...</html>'
                  : 'Tulis catatan, nomor identitas, atau teks rahasia di sini...'
              }
              className={`w-full px-3 py-2 text-sm bg-white/95 border border-emerald-600/40 text-slate-900 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600 ${
                kind === 'html' ? 'font-mono text-xs' : ''
              }`}
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-300 text-xs text-red-800 font-medium">
              {error}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t vault-popup-green-bar grid grid-cols-2 gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="w-full px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl vault-btn-secondary cursor-pointer"
          >
            Tutup
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs sm:text-sm font-bold rounded-xl vault-btn-save transition-colors cursor-pointer disabled:opacity-50"
          >
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
            {isSaving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>
    </div>
  );
};
