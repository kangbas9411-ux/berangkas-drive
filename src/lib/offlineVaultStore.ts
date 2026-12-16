import { Sha256Snapshot } from './cryptoVault';
import { EntryKind, FileCategory } from '../types/vault';

const DB_NAME = 'brankasdrive_offline_db';
const DB_VERSION = 2;
const CACHE_STORE = 'encrypted_containers';
const QUEUE_STORE = 'pending_uploads';
const ACTIVE_UPLOAD_STORE = 'active_upload_tasks';

export interface OfflineQueuedUpload {
  fileId: string;
  ownerUid: string;
  ownerEmail: string;
  cardId: string;
  entryKind: EntryKind;
  driveFileName: string;
  originalName: string;
  mimeType: string;
  category: FileCategory;
  originalSize: number;
  compressedSize: number;
  encryptedSize: number;
  compressionAlgo: 'gzip' | 'none';
  encryptionAlgo: 'AES-256-GCM';
  sha256: string;
  encryptedThumb?: string;
  encryptedBytes: Uint8Array;
  createdAtMs: number;
}

export interface Vlt2ResumeCheckpoint {
  fileId: string;
  driveFileName: string;
  folderId: string;
  sessionUri: string;
  totalEncryptedSize: number;
  chunkCount: number;
  saltBase64: string;
  baseIvBase64: string;
  uploadedOffset: number;
  nextChunkIndex: number;
  pendingTailBase64: string;
  sha256Snapshot: Sha256Snapshot;
}

export interface PersistedUploadTask {
  localId: string;
  ownerUid: string;
  targetCardId: string | null;
  file?: File;
  fileName: string;
  fileSize: number;
  fileType: string;
  selected: boolean;
  stage: 'antre' | 'kompresi' | 'enkripsi' | 'unggah' | 'selesai' | 'offline_queued' | 'gagal';
  progress: number;
  compressedSize?: number;
  encryptedSize?: number;
  compressionAlgo?: 'gzip' | 'none';
  error?: string;
  createdAtMs: number;
  resumeCheckpoint?: Vlt2ResumeCheckpoint;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia di browser ini.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE, { keyPath: 'fileId' });
      }
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        const store = db.createObjectStore(QUEUE_STORE, { keyPath: 'fileId' });
        store.createIndex('by_owner', 'ownerUid', { unique: false });
      }
      if (!db.objectStoreNames.contains(ACTIVE_UPLOAD_STORE)) {
        const store = db.createObjectStore(ACTIVE_UPLOAD_STORE, { keyPath: 'localId' });
        store.createIndex('by_owner', 'ownerUid', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka IndexedDB.'));
  });
}

const MAX_CACHEABLE_BYTES = 20 * 1024 * 1024;

export async function cacheEncryptedContainer(
  fileId: string,
  encryptedBytes: Uint8Array
): Promise<void> {
  if (encryptedBytes.byteLength > MAX_CACHEABLE_BYTES) {
    return;
  }
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      const store = tx.objectStore(CACHE_STORE);
      store.put({
        fileId,
        bytes: encryptedBytes.buffer.slice(
          encryptedBytes.byteOffset,
          encryptedBytes.byteOffset + encryptedBytes.byteLength
        ),
        cachedAtMs: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal if browser denies quota
  }
}

export async function getCachedEncryptedContainer(fileId: string): Promise<Uint8Array | null> {
  try {
    const db = await openOfflineDb();
    const record = await new Promise<{ bytes?: ArrayBuffer } | undefined>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).get(fileId);
      req.onsuccess = () => resolve(req.result as { bytes?: ArrayBuffer } | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (record?.bytes) {
      return new Uint8Array(record.bytes);
    }
    return null;
  } catch {
    return null;
  }
}

export async function removeCachedEncryptedContainer(fileId: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cache cleanup failures
  }
}

export async function enqueueOfflineUpload(item: OfflineQueuedUpload): Promise<void> {
  const db = await openOfflineDb();
  const payload = {
    ...item,
    encryptedBytesBuffer: item.encryptedBytes.buffer.slice(
      item.encryptedBytes.byteOffset,
      item.encryptedBytes.byteOffset + item.encryptedBytes.byteLength
    ),
  };
  delete (payload as Partial<typeof payload> & { encryptedBytes?: Uint8Array }).encryptedBytes;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).put(payload);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  dispatchOfflineQueueChanged();
}

export async function getOfflineUploadQueue(ownerUid: string): Promise<OfflineQueuedUpload[]> {
  try {
    const db = await openOfflineDb();
    const items = await new Promise<OfflineQueuedUpload[]>((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, 'readonly');
      const idx = tx.objectStore(QUEUE_STORE).index('by_owner');
      const req = idx.getAll(ownerUid);
      req.onsuccess = () => {
        const rows = (req.result || []) as Array<
          Omit<OfflineQueuedUpload, 'encryptedBytes'> & { encryptedBytesBuffer: ArrayBuffer }
        >;
        resolve(
          rows
            .map((r) => ({
              fileId: r.fileId,
              ownerUid: r.ownerUid,
              ownerEmail: r.ownerEmail,
              cardId: r.cardId,
              entryKind: r.entryKind,
              driveFileName: r.driveFileName,
              originalName: r.originalName,
              mimeType: r.mimeType,
              category: r.category,
              originalSize: r.originalSize,
              compressedSize: r.compressedSize,
              encryptedSize: r.encryptedSize,
              compressionAlgo: r.compressionAlgo,
              encryptionAlgo: r.encryptionAlgo,
              sha256: r.sha256,
              encryptedThumb: r.encryptedThumb,
              createdAtMs: r.createdAtMs,
              encryptedBytes: new Uint8Array(r.encryptedBytesBuffer),
            }))
            .sort((a, b) => a.createdAtMs - b.createdAtMs)
        );
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items;
  } catch {
    return [];
  }
}

export async function removeOfflineUpload(fileId: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, 'readwrite');
      tx.objectStore(QUEUE_STORE).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    dispatchOfflineQueueChanged();
  } catch {
    // ignore
  }
}

export async function savePersistedUploadTask(task: PersistedUploadTask): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(ACTIVE_UPLOAD_STORE, 'readwrite');
      tx.objectStore(ACTIVE_UPLOAD_STORE).put(task);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal if browser blocks persisting File handle
  }
}

export async function loadPersistedUploadTasks(ownerUid: string): Promise<PersistedUploadTask[]> {
  try {
    const db = await openOfflineDb();
    const tasks = await new Promise<PersistedUploadTask[]>((resolve, reject) => {
      const tx = db.transaction(ACTIVE_UPLOAD_STORE, 'readonly');
      const idx = tx.objectStore(ACTIVE_UPLOAD_STORE).index('by_owner');
      const req = idx.getAll(ownerUid);
      req.onsuccess = () => {
        const list = ((req.result || []) as PersistedUploadTask[]).sort(
          (a, b) => a.createdAtMs - b.createdAtMs
        );
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return tasks;
  } catch {
    return [];
  }
}

export async function removePersistedUploadTask(localId: string): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(ACTIVE_UPLOAD_STORE, 'readwrite');
      tx.objectStore(ACTIVE_UPLOAD_STORE).delete(localId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export const OFFLINE_QUEUE_EVENT = 'brankasdrive:offline-queue-changed';

export function dispatchOfflineQueueChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT));
  }
}
