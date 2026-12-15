import {
  base64ToBytes,
  bytesToBase64,
  decryptVaultContainer,
  encryptVaultContainer,
  toBlobPart,
} from './cryptoVault';
import { VAULT_LIMITS, VaultFileRecord } from '../types/vault';

const PHOTO_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|svg|heic|heif)$/i;
const VIDEO_EXT_RE = /\.(mp4|m4v|mov|webm|mkv|avi|3gp|ogv|flv|wmv)$/i;
const AUDIO_EXT_RE = /\.(mp3|wav|m4a|aac|ogg|opus|flac|wma)$/i;

export function isPhotoFileMeta(fileName: string, mimeType: string, category?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  if (PHOTO_EXT_RE.test(fileName)) return true;
  if (category === 'gambar' && !VIDEO_EXT_RE.test(fileName) && !AUDIO_EXT_RE.test(fileName)) {
    return true;
  }
  return false;
}

export function isVideoFileMeta(fileName: string, mimeType: string, category?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('video/')) return true;
  if (VIDEO_EXT_RE.test(fileName)) return true;
  if (category === 'media' && !AUDIO_EXT_RE.test(fileName) && !mime.startsWith('audio/')) {
    return true;
  }
  return false;
}

export function isPhotoVaultFile(
  file: Pick<VaultFileRecord, 'originalName' | 'mimeType' | 'category' | 'entryKind'>
): boolean {
  if (file.entryKind && file.entryKind !== 'file') return false;
  return isPhotoFileMeta(file.originalName, file.mimeType, file.category);
}

export function isVideoVaultFile(
  file: Pick<VaultFileRecord, 'originalName' | 'mimeType' | 'category' | 'entryKind'>
): boolean {
  if (file.entryKind && file.entryKind !== 'file') return false;
  return isVideoFileMeta(file.originalName, file.mimeType, file.category);
}

export function isMediaPreviewable(
  file: Pick<VaultFileRecord, 'originalName' | 'mimeType' | 'category' | 'entryKind'>
): boolean {
  return isPhotoVaultFile(file) || isVideoVaultFile(file);
}

async function canvasToThumbnailBytes(
  drawFn: (ctx: CanvasRenderingContext2D, targetW: number, targetH: number) => void,
  srcWidth: number,
  srcHeight: number,
  maxDim: number,
  quality: number
): Promise<Uint8Array | null> {
  if (typeof document === 'undefined' || srcWidth <= 0 || srcHeight <= 0) return null;
  const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
  const targetW = Math.max(1, Math.round(srcWidth * scale));
  const targetH = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  drawFn(ctx, targetW, targetH);

  const encode = (type: string, q: number): Promise<Blob | null> =>
    new Promise((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob), type, q);
      } catch {
        resolve(null);
      }
    });

  let blob = await encode('image/webp', quality);
  if (!blob || (blob.type !== 'image/webp' && blob.type !== 'image/jpeg')) {
    blob = await encode('image/jpeg', quality);
  }
  if (!blob) return null;

  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

async function extractPhotoThumbBytes(
  source: Blob,
  maxDim: number,
  quality: number
): Promise<Uint8Array | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(source);
      try {
        return await canvasToThumbnailBytes(
          (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
          bitmap.width,
          bitmap.height,
          maxDim,
          quality
        );
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through to HTMLImageElement fallback
    }
  }

  if (typeof Image === 'undefined' || typeof URL === 'undefined') return null;
  const objUrl = URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = window.setTimeout(() => reject(new Error('Image thumb timeout')), 5000);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Image decode error'));
      };
      el.src = objUrl;
    });

    return await canvasToThumbnailBytes(
      (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxDim,
      quality
    );
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

async function extractVideoThumbBytes(
  source: Blob,
  maxDim: number,
  quality: number
): Promise<Uint8Array | null> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return null;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';

  const objUrl = URL.createObjectURL(source);
  try {
    const ready = await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        resolve(ok);
      };

      const timeoutId = window.setTimeout(() => {
        finish(video.videoWidth > 0 && video.videoHeight > 0);
      }, 4500);

      video.onloadedmetadata = () => {
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        const targetTime = dur > 0.4 ? Math.min(1.0, Math.max(0.15, dur * 0.1)) : 0;
        if (targetTime > 0) {
          try {
            video.currentTime = targetTime;
            return;
          } catch {
            // Ignore seek failure; loadeddata will still fire
          }
        }
      };

      video.onseeked = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          finish(true);
        }
      };

      video.onloadeddata = () => {
        if (video.currentTime === 0 && Number.isFinite(video.duration) && video.duration > 0.5) {
          return;
        }
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          finish(true);
        }
      };

      video.onerror = () => finish(false);
      video.src = objUrl;
      video.load();
    });

    if (!ready || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return null;
    }

    return await canvasToThumbnailBytes(
      (ctx, w, h) => ctx.drawImage(video, 0, 0, w, h),
      video.videoWidth,
      video.videoHeight,
      maxDim,
      quality
    );
  } catch {
    return null;
  } finally {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      // Ignore cleanup error
    }
    URL.revokeObjectURL(objUrl);
  }
}

export async function generateEncryptedMediaThumbnail(
  source: Blob,
  mimeType: string,
  fileName: string,
  passphrase: string
): Promise<string | undefined> {
  if (!passphrase) return undefined;
  const isPhoto = isPhotoFileMeta(fileName, mimeType);
  const isVideo = !isPhoto && isVideoFileMeta(fileName, mimeType);
  if (!isPhoto && !isVideo) return undefined;

  try {
    const attempts = [
      { maxDim: 360, quality: 0.72 },
      { maxDim: 220, quality: 0.55 },
    ];

    for (const { maxDim, quality } of attempts) {
      const thumbBytes = isPhoto
        ? await extractPhotoThumbBytes(source, maxDim, quality)
        : await extractVideoThumbBytes(source, maxDim, quality);

      if (!thumbBytes || thumbBytes.byteLength === 0) return undefined;

      const encrypted = await encryptVaultContainer(thumbBytes, 'none', passphrase);
      const b64 = bytesToBase64(encrypted);
      if (b64.length <= VAULT_LIMITS.maxEncryptedThumbLength) {
        return b64;
      }
    }
    return undefined;
  } catch {
    return undefined;
  }
}

const thumbUrlCache = new Map<string, string>();
const inFlightDecrypts = new Map<string, Promise<string | null>>();
const MAX_CACHED_THUMBS = 350;

function makeThumbCacheKey(fileId: string, encryptedThumb: string, passphrase: string): string {
  const thumbHead = encryptedThumb.slice(0, 24);
  const thumbTail = encryptedThumb.slice(-16);
  const passHint = `${passphrase.length}:${passphrase.slice(0, 3)}`;
  return `${fileId}|${passHint}|${thumbHead}|${thumbTail}`;
}

export function clearThumbnailUrlCache(): void {
  for (const url of thumbUrlCache.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  thumbUrlCache.clear();
  inFlightDecrypts.clear();
}

export async function decryptThumbnailUrl(
  fileId: string,
  encryptedThumb: string,
  passphrase: string
): Promise<string | null> {
  if (!encryptedThumb || !passphrase) return null;

  const key = makeThumbCacheKey(fileId, encryptedThumb, passphrase);
  const cached = thumbUrlCache.get(key);
  if (cached) return cached;

  const existingFlight = inFlightDecrypts.get(key);
  if (existingFlight) return existingFlight;

  const promise = (async (): Promise<string | null> => {
    try {
      const encryptedBytes = base64ToBytes(encryptedThumb);
      const { payload } = await decryptVaultContainer(encryptedBytes, passphrase);
      const mime =
        payload.length >= 12 &&
        payload[0] === 0x52 &&
        payload[1] === 0x49 &&
        payload[2] === 0x46 &&
        payload[3] === 0x46
          ? 'image/webp'
          : 'image/jpeg';
      const blob = new Blob([toBlobPart(payload)], { type: mime });
      const url = URL.createObjectURL(blob);

      if (thumbUrlCache.size >= MAX_CACHED_THUMBS) {
        const firstKey = thumbUrlCache.keys().next().value;
        if (firstKey) {
          const oldUrl = thumbUrlCache.get(firstKey);
          thumbUrlCache.delete(firstKey);
          if (oldUrl) URL.revokeObjectURL(oldUrl);
        }
      }
      thumbUrlCache.set(key, url);
      return url;
    } catch {
      return null;
    } finally {
      inFlightDecrypts.delete(key);
    }
  })();

  inFlightDecrypts.set(key, promise);
  return promise;
}
