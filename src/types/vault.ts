export const OWNER_EMAIL = 'kangbas9411@gmail.com';
export const ADMIN_EMAILS = ['kangbas9411@gmail.com', 'tomyabdy@gmail.com'] as const;

export const VAULT_LIMITS = {
  maxIdLength: 128,
  maxEmailLength: 254,
  maxDisplayNameLength: 120,
  maxPhotoUrlLength: 500,
  maxNoteLength: 200,
  maxFileNameLength: 256,
  maxMimeTypeLength: 160,
  maxDriveIdLength: 256,
  maxCardNameLength: 60,
  maxCardDescLength: 160,
  maxBrandTitleLength: 60,
  maxHeroBadgeLength: 160,
  maxHeroTitleLength: 180,
  maxHeroSubtitleLength: 500,
  maxFeatureTitleLength: 100,
  maxFeatureDescLength: 400,
  maxFooterTextLength: 160,
  maxInlineCiphertextLength: 750000,
  maxEncryptedThumbLength: 65536,
} as const;

export type LandingLayoutMode = 'split-right' | 'split-left' | 'centered';
export type GridColumnsMode = '2' | '3';

export interface AppSettingsRecord {
  settingId: string;
  brandTitle: string;
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  feature4Badge: string;
  feature4Title: string;
  feature4Desc: string;
  footerText: string;
  defaultCardLayout: 'grid' | 'list';
  landingLayout: LandingLayoutMode;
  gridColumns: GridColumnsMode;
  updatedByUid: string;
  updatedAt?: unknown;
}

export const DEFAULT_APP_SETTINGS: Omit<AppSettingsRecord, 'updatedByUid' | 'updatedAt'> = {
  settingId: 'public',
  brandTitle: 'BrankasDrive',
  heroBadge: 'Dikompresi Lossless & Terenkripsi · Langsung Masuk ke Google Drive Anda',
  heroTitle: 'Berangkas file pribadi yang ringkas di Drive, aman tergembok saat disimpan.',
  heroSubtitle:
    'Setiap Foto, Video, URL, HTML, dan Data Pribadi otomatis dikompresi lossless agar hemat kuota, dienkripsi AES-256-GCM dengan sandi Anda, lalu langsung masuk ke Google Drive pribadi Anda. Gabung sekarang secara gratis — rapi, privat, dan dukung seikhlasnya.',
  feature4Badge: '04 · Banyak Menu & Akurat',
  feature4Title: 'Banyak Menu & Penyimpanan Akurat',
  feature4Desc:
    'Tersedia beragam menu rapi (Foto, Video, URL, HTML, Data Pribadi hingga Kartu Kustom) dengan verifikasi SHA-256 yang 100% akurat. Gabung gratis sekarang dengan akun Google Anda — praktis, hemat ruang Drive, dan dukung seikhlasnya.',
  footerText: 'BrankasDrive — Penyimpanan Terenkripsi & Terkompresi',
  defaultCardLayout: 'grid',
  landingLayout: 'split-right',
  gridColumns: '3',
};

export type FileCategory = 'dokumen' | 'gambar' | 'arsip' | 'media' | 'lainnya';
export type EntryKind = 'file' | 'url' | 'html' | 'note';
export type CardIconKey = 'folder' | 'briefcase' | 'heart' | 'shield' | 'code' | 'file' | 'bookmark' | 'key';
export type CardColorKey = 'blue' | 'emerald' | 'amber' | 'rose' | 'cyan' | 'slate';

export interface VaultMenuCardDef {
  cardId: string;
  name: string;
  description: string;
  icon: CardIconKey | 'photo' | 'video' | 'url' | 'html' | 'personal';
  color: CardColorKey;
  isBuiltIn: boolean;
  defaultKind: EntryKind;
}

export const BUILT_IN_CARDS: VaultMenuCardDef[] = [
  {
    cardId: 'foto',
    name: 'Foto',
    description: 'Simpan gambar, foto pribadi, dan dokumen visual terkompresi & terenkripsi.',
    icon: 'photo',
    color: 'blue',
    isBuiltIn: true,
    defaultKind: 'file',
  },
  {
    cardId: 'video',
    name: 'Video',
    description: 'Arsipkan rekaman video dan file media dalam kontainer aman di Google Drive.',
    icon: 'video',
    color: 'cyan',
    isBuiltIn: true,
    defaultKind: 'file',
  },
  {
    cardId: 'url',
    name: 'URL',
    description: 'Simpan tautan penting dan bookmark rahasia dalam bentuk terenkripsi.',
    icon: 'url',
    color: 'emerald',
    isBuiltIn: true,
    defaultKind: 'url',
  },
  {
    cardId: 'html',
    name: 'HTML',
    description: 'Simpan cuplikan kode HTML, arsip halaman web, atau file .html aman.',
    icon: 'html',
    color: 'amber',
    isBuiltIn: true,
    defaultKind: 'html',
  },
  {
    cardId: 'data_pribadi',
    name: 'Data Pribadi',
    description: 'Brankas khusus catatan sensitif, identitas, dan dokumen pribadi rahasia.',
    icon: 'personal',
    color: 'rose',
    isBuiltIn: true,
    defaultKind: 'note',
  },
];

export interface VaultCardRecord {
  cardId: string;
  ownerUid: string;
  name: string;
  description: string;
  icon: CardIconKey;
  color: CardColorKey;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface MemberRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: 'owner' | 'member';
  enabled: boolean;
  requestedAt: unknown;
  updatedAt: unknown;
  driveConnected?: boolean;
  driveConnectedAt?: unknown;
  driveEmail?: string;
  lastLoginAt?: unknown;
  loginAttempts?: number;
}

export interface MemberInviteRecord {
  inviteId: string;
  email: string;
  note: string;
  enabled: boolean;
  createdByUid: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export type VaultStorageProvider = 'drive' | 'firestore' | 'both';

export interface VaultFileRecord {
  fileId: string;
  ownerUid: string;
  ownerEmail: string;
  cardId?: string;
  entryKind?: EntryKind;
  driveFileId: string;
  driveFileName: string;
  driveFolderId: string;
  originalName: string;
  mimeType: string;
  category: FileCategory;
  originalSize: number;
  compressedSize: number;
  encryptedSize: number;
  compressionAlgo: 'gzip' | 'none';
  encryptionAlgo: 'AES-256-GCM';
  sha256: string;
  storageProvider?: VaultStorageProvider;
  inlineCiphertext?: string;
  encryptedThumb?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface VaultConfigRecord {
  uid: string;
  canaryCiphertext: string;
  canarySalt: string;
  canaryIv: string;
  driveFolderId: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface DriveStorageQuota {
  limit?: number;
  usage?: number;
  usageInDrive?: number;
  driveEmail?: string;
}

export function emailToInviteId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 128);
}

export function generateSafeId(prefix = 'id'): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export function inferCardIdFromFile(fileName: string, mimeType: string): string {
  const lower = fileName.toLowerCase();
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|bmp|heic|avif)$/.test(lower)) {
    return 'foto';
  }
  if (mime.startsWith('video/') || /\.(mp4|mov|mkv|webm|avi|m4v)$/.test(lower)) {
    return 'video';
  }
  if (/\.(html?|htm)$/.test(lower) || mime === 'text/html') {
    return 'html';
  }
  if (/\.url$/.test(lower)) {
    return 'url';
  }
  return 'data_pribadi';
}
