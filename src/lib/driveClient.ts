import {
  base64ToBytes,
  bytesToBase64,
  createVlt2StreamingEncryptor,
  Sha256Stream,
  toBlobPart,
  VLT2_CHUNK_SIZE,
  yieldToUi,
} from './cryptoVault';
import { Vlt2ResumeCheckpoint } from './offlineVaultStore';
import { DriveStorageQuota } from '../types/vault';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const VAULT_FOLDER_NAME = 'BrankasDrive Vault';
const MULTIPART_THRESHOLD_BYTES = 4 * 1024 * 1024; // 4 MiB
const RESUMABLE_PUT_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB exact (16 * 256 KiB)

export class DriveAuthExpiredError extends Error {
  constructor(
    message = 'Sesi izin Google Drive berakhir. Silakan hubungkan ulang akun Google Anda.'
  ) {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

const inFlightFolderPromises = new Map<string, Promise<string>>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableHttpStatus(status?: number): boolean {
  return (
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries = 3
): Promise<Response> {
  let attempt = 0;
  while (true) {
    try {
      const res = await fetch(url, init);
      if (isRetryableHttpStatus(res.status) && attempt < maxRetries) {
        attempt += 1;
        await sleep(800 * Math.pow(2, attempt - 1));
        continue;
      }
      return res;
    } catch (err) {
      if (
        attempt < maxRetries &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        attempt += 1;
        await sleep(800 * Math.pow(2, attempt - 1));
        continue;
      }
      throw err;
    }
  }
}

function translateDriveHttpError(status: number, rawMessage?: string): string {
  const msg = rawMessage || '';
  const lower = msg.toLowerCase();
  if (status === 403) {
    if (lower.includes('storagequotaexceeded') || lower.includes('quota')) {
      return 'Penyimpanan Google Drive Anda penuh. Kosongkan ruang Drive lalu coba unggah kembali.';
    }
    if (lower.includes('insufficient') || lower.includes('permission') || lower.includes('scope')) {
      return 'Izin akses Google Drive belum lengkap. Klik Hubungkan Google Drive dan centang izin penyimpanan file.';
    }
    if (lower.includes('accessnotconfigured') || lower.includes('has not been used')) {
      return 'Google Drive API belum aktif pada proyek Cloud aplikasi ini.';
    }
    if (lower.includes('ratelimit') || lower.includes('userratelimit')) {
      return 'Terlalu banyak permintaan ke Google Drive. Tunggu beberapa detik lalu coba lagi.';
    }
  }
  if (status === 404 || status === 410) {
    return 'Folder atau sesi unggahan di Google Drive tidak ditemukan atau kedaluwarsa.';
  }
  return msg || `Google Drive HTTP ${status}`;
}

async function parseDriveError(res: Response): Promise<never> {
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  let rawMessage = '';
  try {
    const body = await res.json();
    if (body?.error?.message) {
      rawMessage = String(body.error.message);
    }
  } catch {
    // ignore JSON parse failure
  }
  const err = new Error(translateDriveHttpError(res.status, rawMessage)) as Error & {
    httpStatus?: number;
  };
  err.httpStatus = res.status;
  throw err;
}

export async function ensureVaultFolder(
  accessToken: string,
  existingFolderId?: string
): Promise<string> {
  const cacheKey = `${accessToken.slice(-16)}:${existingFolderId || ''}`;
  const existingPromise = inFlightFolderPromises.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = (async () => {
    if (existingFolderId && existingFolderId !== 'firestore_cloud') {
      const checkRes = await fetchWithRetry(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(existingFolderId)}?fields=id,trashed`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (checkRes.status === 401) {
        throw new DriveAuthExpiredError();
      }
      if (checkRes.ok) {
        const folderMeta = await checkRes.json();
        if (folderMeta?.id && !folderMeta.trashed) {
          return folderMeta.id as string;
        }
      }
    }

    // Search for existing BrankasDrive Vault folder created by this app
    const query = encodeURIComponent(
      `name = '${VAULT_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    );
    const searchRes = await fetchWithRetry(
      `${DRIVE_API_BASE}/files?q=${query}&fields=files(id,name)&pageSize=5`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!searchRes.ok) {
      await parseDriveError(searchRes);
    }
    const searchData = await searchRes.json();
    if (Array.isArray(searchData.files) && searchData.files.length > 0) {
      return searchData.files[0].id as string;
    }

    // Create dedicated folder
    const createRes = await fetchWithRetry(`${DRIVE_API_BASE}/files?fields=id`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: VAULT_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
        description: 'Folder penyimpanan terenkripsi AES-256-GCM milik BrankasDrive',
      }),
    });
    if (!createRes.ok) {
      await parseDriveError(createRes);
    }
    const created = await createRes.json();
    return created.id as string;
  })().finally(() => {
    inFlightFolderPromises.delete(cacheKey);
  });

  inFlightFolderPromises.set(cacheKey, promise);
  return promise;
}

async function initiateResumableUploadSession(
  accessToken: string,
  folderId: string,
  driveFileName: string,
  totalBytes: number
): Promise<string> {
  const metadata = {
    name: driveFileName,
    parents: [folderId],
    mimeType: 'application/octet-stream',
    description: 'BrankasDrive Encrypted & Compressed Container',
  };

  const res = await fetchWithRetry(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,size`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'application/octet-stream',
        'X-Upload-Content-Length': String(totalBytes),
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!res.ok) {
    await parseDriveError(res);
  }

  const sessionUri = res.headers.get('Location');
  if (!sessionUri) {
    throw new Error('Google Drive tidak mengembalikan URI sesi unggahan resumable.');
  }
  return sessionUri;
}

function sendResumableChunkOnce(
  sessionUri: string,
  chunkBlob: Blob,
  start: number,
  end: number,
  totalBytes: number,
  onChunkProgress?: (loadedBytes: number) => void
): Promise<{ status: number; data?: { id: string; name: string; size: number } }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', sessionUri);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('Content-Range', `bytes ${start}-${end}/${totalBytes}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onChunkProgress) {
        onChunkProgress(event.loaded);
      }
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        reject(new DriveAuthExpiredError());
        return;
      }
      if (xhr.status === 308) {
        resolve({ status: 308 });
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText);
          resolve({
            status: xhr.status,
            data: {
              id: parsed.id,
              name: parsed.name,
              size: Number(parsed.size || totalBytes),
            },
          });
        } catch {
          reject(new Error('Respon unggahan Google Drive tidak valid.'));
        }
        return;
      }

      let rawMsg = '';
      try {
        const parsed = JSON.parse(xhr.responseText);
        if (parsed?.error?.message) rawMsg = String(parsed.error.message);
      } catch {
        // ignore
      }
      const err = new Error(translateDriveHttpError(xhr.status, rawMsg)) as Error & {
        httpStatus?: number;
      };
      err.httpStatus = xhr.status;
      reject(err);
    };

    xhr.onerror = () => {
      const err = new Error('Koneksi jaringan terputus saat mengunggah ke Google Drive.') as Error & {
        isNetworkError?: boolean;
      };
      err.isNetworkError = true;
      reject(err);
    };

    xhr.onabort = () => {
      reject(new Error('Unggahan ke Google Drive dibatalkan.'));
    };

    xhr.send(chunkBlob);
  });
}

async function sendResumableChunkWithRetry(
  sessionUri: string,
  chunkBlob: Blob,
  start: number,
  end: number,
  totalBytes: number,
  onChunkProgress?: (loadedBytes: number) => void
): Promise<{ status: number; data?: { id: string; name: string; size: number } }> {
  let attempt = 0;
  while (true) {
    try {
      return await sendResumableChunkOnce(
        sessionUri,
        chunkBlob,
        start,
        end,
        totalBytes,
        onChunkProgress
      );
    } catch (err) {
      const e = err as Error & { httpStatus?: number; isNetworkError?: boolean };
      const retryable = Boolean(e.isNetworkError) || isRetryableHttpStatus(e.httpStatus);
      if (retryable && attempt < 4 && (typeof navigator === 'undefined' || navigator.onLine)) {
        attempt += 1;
        await sleep(900 * attempt);
        continue;
      }
      throw err;
    }
  }
}

function sendMultipartOnce(
  accessToken: string,
  boundary: string,
  bodyBlob: Blob,
  fallbackSize: number,
  onProgress?: (percent: number) => void
): Promise<{ id: string; name: string; size: number }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,size`);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('Content-Type', `multipart/related; boundary=${boundary}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        reject(new DriveAuthExpiredError());
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText);
          resolve({
            id: parsed.id,
            name: parsed.name,
            size: Number(parsed.size || fallbackSize),
          });
        } catch {
          reject(new Error('Respon unggahan Google Drive tidak valid.'));
        }
      } else {
        let rawMsg = '';
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed?.error?.message) rawMsg = String(parsed.error.message);
        } catch {
          // ignore
        }
        const err = new Error(translateDriveHttpError(xhr.status, rawMsg)) as Error & {
          httpStatus?: number;
        };
        err.httpStatus = xhr.status;
        reject(err);
      }
    };

    xhr.onerror = () => {
      const err = new Error('Koneksi jaringan terputus saat mengunggah ke Google Drive.') as Error & {
        isNetworkError?: boolean;
      };
      err.isNetworkError = true;
      reject(err);
    };

    xhr.onabort = () => {
      reject(new Error('Unggahan ke Google Drive dibatalkan.'));
    };

    xhr.send(bodyBlob);
  });
}

export async function uploadEncryptedBlobToDrive(
  accessToken: string,
  folderId: string,
  driveFileName: string,
  encryptedBytes: Uint8Array,
  onProgress?: (percent: number) => void
): Promise<{ id: string; name: string; size: number }> {
  // Use official Resumable Upload for payloads > 4 MiB (prevents mobile timeouts & extra array copies)
  if (encryptedBytes.byteLength > MULTIPART_THRESHOLD_BYTES) {
    const total = encryptedBytes.byteLength;
    const sessionUri = await initiateResumableUploadSession(
      accessToken,
      folderId,
      driveFileName,
      total
    );

    let offset = 0;
    while (offset < total) {
      const nextEndExclusive = Math.min(offset + RESUMABLE_PUT_CHUNK_BYTES, total);
      const chunkSlice = encryptedBytes.subarray(offset, nextEndExclusive);
      const chunkBlob = new Blob([toBlobPart(chunkSlice)], { type: 'application/octet-stream' });

      const result = await sendResumableChunkWithRetry(
        sessionUri,
        chunkBlob,
        offset,
        nextEndExclusive - 1,
        total,
        (loaded) => {
          if (onProgress) {
            onProgress(Math.min(99, Math.round(((offset + loaded) / total) * 100)));
          }
        }
      );

      offset = nextEndExclusive;
      if (onProgress) {
        onProgress(Math.round((offset / total) * 100));
      }

      if (result.data) {
        return result.data;
      }
    }

    throw new Error('Unggahan resumable ke Google Drive selesai tanpa metadata file.');
  }

  // <= 4 MiB: Multipart upload using Blob parts + transient network/5xx retry
  const boundary = `brankas_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const metadata = JSON.stringify({
    name: driveFileName,
    parents: [folderId],
    mimeType: 'application/octet-stream',
    description: 'BrankasDrive VLT1 Encrypted & Compressed Container',
  });

  const encoder = new TextEncoder();
  const part1 = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`
  );
  const part3 = encoder.encode(`\r\n--${boundary}--`);
  const bodyBlob = new Blob([part1, toBlobPart(encryptedBytes), part3]);

  let attempt = 0;
  while (true) {
    try {
      return await sendMultipartOnce(
        accessToken,
        boundary,
        bodyBlob,
        encryptedBytes.byteLength,
        onProgress
      );
    } catch (err) {
      const e = err as Error & { httpStatus?: number; isNetworkError?: boolean };
      const retryable = Boolean(e.isNetworkError) || isRetryableHttpStatus(e.httpStatus);
      if (retryable && attempt < 3 && (typeof navigator === 'undefined' || navigator.onLine)) {
        attempt += 1;
        await sleep(800 * attempt);
        continue;
      }
      throw err;
    }
  }
}

async function verifyResumableOffset(
  sessionUri: string,
  totalBytes: number
): Promise<number | null> {
  try {
    const res = await fetch(sessionUri, {
      method: 'PUT',
      headers: {
        'Content-Range': `bytes */${totalBytes}`,
      },
    });
    if (res.status === 308) {
      const range = res.headers.get('Range');
      if (!range) return 0;
      const match = /bytes=0-(\d+)/.exec(range);
      if (match) {
        return Number(match[1]) + 1;
      }
      return 0;
    }
    return null;
  } catch {
    return null;
  }
}

async function runVlt2UploadAttempt(params: {
  accessToken: string;
  folderId: string;
  driveFileName: string;
  file: File;
  passphrase: string;
  fileId: string;
  checkpoint?: Vlt2ResumeCheckpoint;
  onCheckpoint?: (checkpoint: Vlt2ResumeCheckpoint) => void;
  onStage?: (stage: 'enkripsi' | 'unggah', encryptedSize: number) => void;
  onProgress?: (percent: number) => void;
}): Promise<{ id: string; name: string; size: number; encryptedSize: number; sha256: string }> {
  const {
    accessToken,
    folderId,
    driveFileName,
    file,
    passphrase,
    fileId,
    checkpoint,
    onCheckpoint,
    onStage,
    onProgress,
  } = params;

  let canResume = false;
  if (checkpoint && checkpoint.sessionUri && checkpoint.nextChunkIndex > 0) {
    const remoteOffset = await verifyResumableOffset(
      checkpoint.sessionUri,
      checkpoint.totalEncryptedSize
    );
    if (remoteOffset !== null && remoteOffset === checkpoint.uploadedOffset) {
      canResume = true;
    }
  }

  const {
    chunkCount,
    totalEncryptedSize,
    headerBytes,
    saltBase64,
    baseIvBase64,
    encryptChunk,
  } = await createVlt2StreamingEncryptor(
    file.size,
    passphrase,
    canResume && checkpoint
      ? { saltBase64: checkpoint.saltBase64, baseIvBase64: checkpoint.baseIvBase64 }
      : undefined
  );

  onStage?.('enkripsi', totalEncryptedSize);
  onProgress?.(
    canResume && checkpoint
      ? Math.min(95, 5 + Math.round((checkpoint.uploadedOffset / totalEncryptedSize) * 90))
      : 5
  );

  const sessionUri =
    canResume && checkpoint
      ? checkpoint.sessionUri
      : await initiateResumableUploadSession(
          accessToken,
          folderId,
          driveFileName,
          totalEncryptedSize
        );

  onStage?.('unggah', totalEncryptedSize);

  const sha256 =
    canResume && checkpoint
      ? Sha256Stream.fromSnapshot(checkpoint.sha256Snapshot)
      : new Sha256Stream();
  const pendingParts: Uint8Array[] = [];
  let pendingBytes = 0;
  let uploadedOffset = canResume && checkpoint ? checkpoint.uploadedOffset : 0;
  const startChunkIndex = canResume && checkpoint ? checkpoint.nextChunkIndex : 0;

  const pushPart = (part: Uint8Array) => {
    if (part.byteLength === 0) return;
    pendingParts.push(part);
    pendingBytes += part.byteLength;
  };

  const snapshotPendingTailBase64 = (): string => {
    if (pendingBytes === 0) return '';
    const merged = new Uint8Array(pendingBytes);
    let pos = 0;
    for (const p of pendingParts) {
      merged.set(p, pos);
      pos += p.byteLength;
    }
    return bytesToBase64(merged);
  };

  const takeBlob = (exactCount: number): Blob => {
    const outParts: BlobPart[] = [];
    let needed = exactCount;
    while (needed > 0 && pendingParts.length > 0) {
      const head = pendingParts[0];
      if (head.byteLength <= needed) {
        outParts.push(toBlobPart(head));
        needed -= head.byteLength;
        pendingParts.shift();
      } else {
        outParts.push(toBlobPart(head.subarray(0, needed)));
        pendingParts[0] = head.subarray(needed);
        needed = 0;
      }
    }
    pendingBytes -= exactCount;
    return new Blob(outParts, { type: 'application/octet-stream' });
  };

  if (canResume && checkpoint) {
    if (checkpoint.pendingTailBase64) {
      pushPart(base64ToBytes(checkpoint.pendingTailBase64));
    }
  } else {
    pushPart(headerBytes);
  }

  for (let i = startChunkIndex; i < chunkCount; i++) {
    const start = i * VLT2_CHUNK_SIZE;
    const end = Math.min(file.size, start + VLT2_CHUNK_SIZE);
    let plainBuffer: ArrayBuffer;
    try {
      plainBuffer = await file.slice(start, end).arrayBuffer();
    } catch {
      throw new Error(
        'Izin baca file dari perangkat terputus. Pilih ulang file ini untuk melanjutkan unggahan.'
      );
    }
    const plainBytes = new Uint8Array(plainBuffer);

    sha256.update(plainBytes);
    const encryptedFrame = await encryptChunk(i, plainBytes);
    pushPart(encryptedFrame);

    let flushedChunk = false;
    while (
      pendingBytes >= RESUMABLE_PUT_CHUNK_BYTES &&
      uploadedOffset + RESUMABLE_PUT_CHUNK_BYTES < totalEncryptedSize
    ) {
      const chunkBlob = takeBlob(RESUMABLE_PUT_CHUNK_BYTES);
      const chunkStart = uploadedOffset;
      const chunkEnd = uploadedOffset + RESUMABLE_PUT_CHUNK_BYTES - 1;

      await sendResumableChunkWithRetry(
        sessionUri,
        chunkBlob,
        chunkStart,
        chunkEnd,
        totalEncryptedSize,
        (loaded) => {
          if (onProgress) {
            const pct = 5 + Math.round(((chunkStart + loaded) / totalEncryptedSize) * 90);
            onProgress(Math.min(95, pct));
          }
        }
      );

      uploadedOffset += RESUMABLE_PUT_CHUNK_BYTES;
      flushedChunk = true;
      onProgress?.(Math.min(95, 5 + Math.round((uploadedOffset / totalEncryptedSize) * 90)));
    }

    if (flushedChunk && onCheckpoint) {
      onCheckpoint({
        fileId,
        driveFileName,
        folderId,
        sessionUri,
        totalEncryptedSize,
        chunkCount,
        saltBase64,
        baseIvBase64,
        uploadedOffset,
        nextChunkIndex: i + 1,
        pendingTailBase64: snapshotPendingTailBase64(),
        sha256Snapshot: sha256.getSnapshot(),
      });
    }

    await yieldToUi();
  }

  const remaining = totalEncryptedSize - uploadedOffset;
  if (remaining <= 0 || remaining !== pendingBytes) {
    throw new Error('Ukuran akhir kontainer VLT2 tidak konsisten sebelum finalisasi unggahan.');
  }

  const finalBlob = takeBlob(remaining);
  const finalRes = await sendResumableChunkWithRetry(
    sessionUri,
    finalBlob,
    uploadedOffset,
    totalEncryptedSize - 1,
    totalEncryptedSize,
    (loaded) => {
      if (onProgress) {
        const pct = 5 + Math.round(((uploadedOffset + loaded) / totalEncryptedSize) * 90);
        onProgress(Math.min(97, pct));
      }
    }
  );

  if (!finalRes.data) {
    throw new Error('Google Drive tidak mengembalikan ID file setelah unggahan selesai.');
  }

  onProgress?.(98);

  return {
    id: finalRes.data.id,
    name: finalRes.data.name,
    size: finalRes.data.size,
    encryptedSize: totalEncryptedSize,
    sha256: sha256.digestHex(),
  };
}

/**
 * Memory-safe streaming VLT2 encryption + Google Drive Resumable Upload for large files (> 16 MiB).
 * Automatically restarts fresh if a resumed Drive session URI expired (HTTP 404/410).
 */
export async function uploadStreamingVlt2ToDrive(params: {
  accessToken: string;
  folderId: string;
  driveFileName: string;
  file: File;
  passphrase: string;
  fileId?: string;
  checkpoint?: Vlt2ResumeCheckpoint;
  onCheckpoint?: (checkpoint: Vlt2ResumeCheckpoint) => void;
  onStage?: (stage: 'enkripsi' | 'unggah', encryptedSize: number) => void;
  onProgress?: (percent: number) => void;
}): Promise<{ id: string; name: string; size: number; encryptedSize: number; sha256: string }> {
  const fileId = params.fileId || '';
  try {
    return await runVlt2UploadAttempt({
      ...params,
      fileId,
    });
  } catch (err) {
    const httpStatus = (err as { httpStatus?: number })?.httpStatus;
    if (params.checkpoint && (httpStatus === 404 || httpStatus === 410)) {
      return await runVlt2UploadAttempt({
        ...params,
        fileId,
        checkpoint: undefined,
      });
    }
    throw err;
  }
}

export async function downloadEncryptedBlobFromDrive(
  accessToken: string,
  driveFileId: string
): Promise<Uint8Array> {
  const res = await fetchWithRetry(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    await parseDriveError(res);
  }
  const buffer = await res.arrayBuffer();
  return new Uint8Array(buffer);
}

export async function deleteDriveFile(accessToken: string, driveFileId: string): Promise<void> {
  if (!driveFileId || driveFileId === 'firestore_inline') {
    return;
  }
  const res = await fetchWithRetry(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 404) {
    return;
  }
  if (!res.ok) {
    await parseDriveError(res);
  }
}

const PENDING_DRIVE_DELETE_PREFIX = 'brankas_pending_drive_deletes_';

export function enqueuePendingDriveDelete(uid: string, driveFileId: string): void {
  if (typeof localStorage === 'undefined' || !uid || !driveFileId || driveFileId === 'firestore_inline') {
    return;
  }
  try {
    const key = `${PENDING_DRIVE_DELETE_PREFIX}${uid}`;
    const raw = localStorage.getItem(key);
    const existing: string[] = raw ? (JSON.parse(raw) as string[]) : [];
    if (!existing.includes(driveFileId)) {
      existing.push(driveFileId);
      localStorage.setItem(key, JSON.stringify(existing));
    }
  } catch {
    // ignore storage errors
  }
}

export async function flushPendingDriveDeletes(uid: string, accessToken: string): Promise<void> {
  if (typeof localStorage === 'undefined' || !uid || !accessToken) {
    return;
  }
  const key = `${PENDING_DRIVE_DELETE_PREFIX}${uid}`;
  let pending: string[] = [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      localStorage.removeItem(key);
      return;
    }
    pending = parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return;
  }

  if (pending.length === 0) return;

  const remaining: string[] = [];
  for (let i = 0; i < pending.length; i += 1) {
    const driveFileId = pending[i];
    try {
      await deleteDriveFile(accessToken, driveFileId);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        remaining.push(...pending.slice(i));
        break;
      }
      remaining.push(driveFileId);
    }
  }

  try {
    if (remaining.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(remaining));
    }
  } catch {
    // ignore storage errors
  }
}

export async function fetchDriveQuota(accessToken: string): Promise<DriveStorageQuota | null> {
  const res = await fetch(`${DRIVE_API_BASE}/about?fields=storageQuota,user(emailAddress)`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    return null;
  }
  const data = await res.json();
  if (!data?.storageQuota) return null;
  return {
    limit: data.storageQuota.limit ? Number(data.storageQuota.limit) : undefined,
    usage: data.storageQuota.usage ? Number(data.storageQuota.usage) : undefined,
    usageInDrive: data.storageQuota.usageInDrive ? Number(data.storageQuota.usageInDrive) : undefined,
    driveEmail:
      typeof data?.user?.emailAddress === 'string' ? data.user.emailAddress : undefined,
  };
}
