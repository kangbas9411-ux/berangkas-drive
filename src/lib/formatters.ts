import { FileCategory } from '../types/vault';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exponent);
  return `${value >= 100 || exponent === 0 ? value.toFixed(0) : value.toFixed(2)} ${units[exponent]}`;
}

export function calcSavingsPercent(originalSize: number, storedSize: number): number {
  if (originalSize <= 0) return 0;
  const diff = originalSize - storedSize;
  return Math.max(0, Math.round((diff / originalSize) * 100));
}

export function inferCategory(fileName: string, mimeType: string): FileCategory {
  const lower = fileName.toLowerCase();
  const mime = mimeType.toLowerCase();

  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|bmp|heic|avif)$/.test(lower)) {
    return 'gambar';
  }
  if (
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    /\.(mp4|mov|mkv|webm|mp3|wav|flac|m4a|ogg)$/.test(lower)
  ) {
    return 'media';
  }
  if (/\.(zip|rar|7z|tar|gz|bz2|xz|iso)$/.test(lower)) {
    return 'arsip';
  }
  if (
    mime.startsWith('text/') ||
    mime.includes('pdf') ||
    mime.includes('document') ||
    mime.includes('spreadsheet') ||
    mime.includes('presentation') ||
    mime.includes('json') ||
    mime.includes('xml') ||
    /\.(pdf|docx?|xlsx?|pptx?|txt|csv|md|json|xml|sql|ts|tsx|js|py)$/.test(lower)
  ) {
    return 'dokumen';
  }
  return 'lainnya';
}

export function getCategoryLabel(category: FileCategory): string {
  switch (category) {
    case 'dokumen':
      return 'Dokumen';
    case 'gambar':
      return 'Gambar';
    case 'arsip':
      return 'Arsip';
    case 'media':
      return 'Media';
    default:
      return 'Lainnya';
  }
}

export function formatTimestampID(ts: unknown): string {
  if (!ts) return 'Baru saja';
  let date: Date | null = null;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    date = new Date(ts);
  }
  if (!date || Number.isNaN(date.getTime())) return 'Baru saja';

  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
