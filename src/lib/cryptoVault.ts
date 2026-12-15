import { gzipSync, gunzipSync } from 'fflate';

const MAGIC_HEADER_V1 = new Uint8Array([0x56, 0x4c, 0x54, 0x31]); // "VLT1"
const MAGIC_HEADER_V2 = new Uint8Array([0x56, 0x4c, 0x54, 0x32]); // "VLT2"
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const PBKDF2_ITERATIONS = 200_000;
const CANARY_PLAINTEXT = 'BRANKASDRIVE_CANARY_V1';

export const VLT2_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MiB plaintext per chunk
export const VLT2_HEADER_SIZE = 45; // 4 magic + 1 flags + 4 chunkSize + 16 salt + 12 baseIv + 4 chunkCount + 4 reserved
const VLT2_TAG_LENGTH = 16;

function toBufferSource(bytes: Uint8Array): BufferSource {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function toBlobPart(bytes: Uint8Array): BlobPart {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Incremental SHA-256 (FIPS 180-4) for streaming large files without allocating duplicate buffers
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export interface Sha256Snapshot {
  h: [number, number, number, number, number, number, number, number];
  blockBase64: string;
  blockLen: number;
  totalBytes: number;
}

export class Sha256Stream {
  private h0 = 0x6a09e667;
  private h1 = 0xbb67ae85;
  private h2 = 0x3c6ef372;
  private h3 = 0xa54ff53a;
  private h4 = 0x510e527f;
  private h5 = 0x9b05688c;
  private h6 = 0x1f83d9ab;
  private h7 = 0x5be0cd19;
  private block = new Uint8Array(64);
  private blockLen = 0;
  private totalBytes = 0;
  private w = new Uint32Array(64);

  getSnapshot(): Sha256Snapshot {
    return {
      h: [this.h0, this.h1, this.h2, this.h3, this.h4, this.h5, this.h6, this.h7],
      blockBase64: bytesToBase64(this.block.subarray(0, this.blockLen)),
      blockLen: this.blockLen,
      totalBytes: this.totalBytes,
    };
  }

  static fromSnapshot(snap: Sha256Snapshot): Sha256Stream {
    const s = new Sha256Stream();
    [s.h0, s.h1, s.h2, s.h3, s.h4, s.h5, s.h6, s.h7] = snap.h;
    const raw = base64ToBytes(snap.blockBase64);
    s.block.set(raw.subarray(0, 64), 0);
    s.blockLen = snap.blockLen;
    s.totalBytes = snap.totalBytes;
    return s;
  }

  private compressBlock(buf: Uint8Array, offset: number): void {
    const w = this.w;
    for (let i = 0; i < 16; i++) {
      const idx = offset + i * 4;
      w[i] =
        ((buf[idx] << 24) | (buf[idx + 1] << 16) | (buf[idx + 2] << 8) | buf[idx + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = this.h0;
    let b = this.h1;
    let c = this.h2;
    let d = this.h3;
    let e = this.h4;
    let f = this.h5;
    let g = this.h6;
    let h = this.h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    this.h0 = (this.h0 + a) >>> 0;
    this.h1 = (this.h1 + b) >>> 0;
    this.h2 = (this.h2 + c) >>> 0;
    this.h3 = (this.h3 + d) >>> 0;
    this.h4 = (this.h4 + e) >>> 0;
    this.h5 = (this.h5 + f) >>> 0;
    this.h6 = (this.h6 + g) >>> 0;
    this.h7 = (this.h7 + h) >>> 0;
  }

  update(data: Uint8Array): void {
    let offset = 0;
    let remaining = data.byteLength;
    this.totalBytes += remaining;

    if (this.blockLen > 0) {
      const needed = Math.min(64 - this.blockLen, remaining);
      this.block.set(data.subarray(0, needed), this.blockLen);
      this.blockLen += needed;
      offset += needed;
      remaining -= needed;
      if (this.blockLen === 64) {
        this.compressBlock(this.block, 0);
        this.blockLen = 0;
      }
    }

    while (remaining >= 64) {
      this.compressBlock(data, offset);
      offset += 64;
      remaining -= 64;
    }

    if (remaining > 0) {
      this.block.set(data.subarray(offset), 0);
      this.blockLen = remaining;
    }
  }

  digestHex(): string {
    const bitLen = this.totalBytes * 8;
    const highBits = Math.floor(bitLen / 0x100000000);
    const lowBits = bitLen >>> 0;

    this.block[this.blockLen++] = 0x80;
    if (this.blockLen > 56) {
      this.block.fill(0, this.blockLen, 64);
      this.compressBlock(this.block, 0);
      this.blockLen = 0;
    }
    this.block.fill(0, this.blockLen, 56);

    const view = new DataView(this.block.buffer, this.block.byteOffset, 64);
    view.setUint32(56, highBits, false);
    view.setUint32(60, lowBits, false);
    this.compressBlock(this.block, 0);

    const words = [this.h0, this.h1, this.h2, this.h3, this.h4, this.h5, this.h6, this.h7];
    return words.map((w) => w.toString(16).padStart(8, '0')).join('');
  }
}

export async function computeSha256Hex(data: Uint8Array): Promise<string> {
  const digestBuffer = await crypto.subtle.digest('SHA-256', toBufferSource(data));
  const hashArray = new Uint8Array(digestBuffer);
  return Array.from(hashArray, (b) => b.toString(16).padStart(2, '0')).join('');
}

const ALREADY_COMPRESSED_EXT_RE =
  /\.(mp4|m4v|mov|mkv|webm|avi|3gp|flv|wmv|mp3|aac|m4a|ogg|opus|flac|wma|jpe?g|png|webp|gif|avif|heic|heif|zip|apk|aab|ipa|rar|7z|gz|tgz|bz2|xz|zst|pdf|docx|xlsx|pptx|woff2?)$/i;

export function shouldSkipLosslessCompression(fileName?: string, mimeType?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('video/') || mime.startsWith('audio/')) {
    return true;
  }
  if (mime.startsWith('image/') && !mime.includes('svg') && !mime.includes('bmp') && !mime.includes('tiff')) {
    return true;
  }
  if (
    mime === 'application/zip' ||
    mime === 'application/x-zip-compressed' ||
    mime === 'application/vnd.android.package-archive' ||
    mime === 'application/gzip' ||
    mime === 'application/x-rar-compressed' ||
    mime === 'application/x-7z-compressed' ||
    mime === 'application/pdf'
  ) {
    return true;
  }
  if (fileName && ALREADY_COMPRESSED_EXT_RE.test(fileName)) {
    return true;
  }
  return false;
}

export function compressLossless(
  data: Uint8Array,
  meta?: { fileName?: string; mimeType?: string }
): { payload: Uint8Array; algo: 'gzip' | 'none' } {
  if (data.byteLength === 0) {
    return { payload: data, algo: 'none' };
  }

  if (shouldSkipLosslessCompression(meta?.fileName, meta?.mimeType)) {
    return { payload: data, algo: 'none' };
  }

  // Avoid synchronous OOM / main-thread freeze on very large blobs on mobile browsers
  if (data.byteLength > 24 * 1024 * 1024) {
    return { payload: data, algo: 'none' };
  }

  // Probe compressibility on first 64 KiB for files > 2 MiB so incompressible files skip full gzip
  if (data.byteLength > 2 * 1024 * 1024) {
    const probe = data.subarray(0, 64 * 1024);
    const probedZip = gzipSync(probe, { level: 4 });
    if (probedZip.byteLength >= probe.byteLength * 0.96) {
      return { payload: data, algo: 'none' };
    }
  }

  const gzipped = gzipSync(data, { level: 6 });
  if (gzipped.byteLength < data.byteLength) {
    return { payload: gzipped, algo: 'gzip' };
  }
  return { payload: data, algo: 'none' };
}

export function decompressLossless(payload: Uint8Array, algo: 'gzip' | 'none'): Uint8Array {
  if (algo === 'gzip') {
    return gunzipSync(payload);
  }
  return payload;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toBufferSource(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function buildChunkIv(baseIv: Uint8Array, chunkIndex: number): Uint8Array {
  const iv = new Uint8Array(IV_LENGTH);
  iv.set(baseIv, 0);
  iv[8] ^= (chunkIndex >>> 24) & 0xff;
  iv[9] ^= (chunkIndex >>> 16) & 0xff;
  iv[10] ^= (chunkIndex >>> 8) & 0xff;
  iv[11] ^= chunkIndex & 0xff;
  return iv;
}

/**
 * Encrypts compressed bytes into a self-describing VLT1 binary container:
 * [0..3]  = "VLT1"
 * [4]     = flags (0x01 = gzip, 0x00 = none)
 * [5..20] = 16-byte random PBKDF2 salt
 * [21..32]= 12-byte random AES-GCM IV
 * [33..]  = AES-256-GCM ciphertext + 16-byte auth tag
 */
export async function encryptVaultContainer(
  compressedPayload: Uint8Array,
  algo: 'gzip' | 'none',
  passphrase: string
): Promise<Uint8Array> {
  const salt = new Uint8Array(SALT_LENGTH);
  const iv = new Uint8Array(IV_LENGTH);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt);
  const ciphertextBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toBufferSource(iv) },
    key,
    toBufferSource(compressedPayload)
  );
  const ciphertext = new Uint8Array(ciphertextBuf);

  const headerSize = MAGIC_HEADER_V1.length + 1 + SALT_LENGTH + IV_LENGTH;
  const container = new Uint8Array(headerSize + ciphertext.byteLength);
  container.set(MAGIC_HEADER_V1, 0);
  container[4] = algo === 'gzip' ? 0x01 : 0x00;
  container.set(salt, 5);
  container.set(iv, 5 + SALT_LENGTH);
  container.set(ciphertext, headerSize);

  return container;
}

/**
 * Streaming VLT2 chunked encryptor for large files (> 16 MiB) so mobile browsers
 * only hold ~4-8 MiB in memory at a time instead of duplicating 80+ MB files.
 */
export async function createVlt2StreamingEncryptor(
  fileSize: number,
  passphrase: string,
  restored?: { saltBase64: string; baseIvBase64: string }
): Promise<{
  chunkCount: number;
  totalEncryptedSize: number;
  headerBytes: Uint8Array;
  saltBase64: string;
  baseIvBase64: string;
  encryptChunk: (chunkIndex: number, plainChunk: Uint8Array) => Promise<Uint8Array>;
}> {
  const chunkCount = Math.max(1, Math.ceil(fileSize / VLT2_CHUNK_SIZE));
  const totalEncryptedSize =
    VLT2_HEADER_SIZE + fileSize + chunkCount * (4 + VLT2_TAG_LENGTH);

  const salt = new Uint8Array(SALT_LENGTH);
  const baseIv = new Uint8Array(IV_LENGTH);
  if (restored) {
    salt.set(base64ToBytes(restored.saltBase64).subarray(0, SALT_LENGTH));
    baseIv.set(base64ToBytes(restored.baseIvBase64).subarray(0, IV_LENGTH));
  } else {
    crypto.getRandomValues(salt);
    crypto.getRandomValues(baseIv);
  }

  const key = await deriveAesKey(passphrase, salt);

  const headerBytes = new Uint8Array(VLT2_HEADER_SIZE);
  const view = new DataView(headerBytes.buffer);
  headerBytes.set(MAGIC_HEADER_V2, 0);
  headerBytes[4] = 0x00; // flags: raw chunks (no gzip)
  view.setUint32(5, VLT2_CHUNK_SIZE, false);
  headerBytes.set(salt, 9);
  headerBytes.set(baseIv, 25);
  view.setUint32(37, chunkCount, false);
  view.setUint32(41, 0, false);

  const encryptChunk = async (chunkIndex: number, plainChunk: Uint8Array): Promise<Uint8Array> => {
    const chunkIv = buildChunkIv(baseIv, chunkIndex);
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toBufferSource(chunkIv) },
      key,
      toBufferSource(plainChunk)
    );
    const cipherLen = cipherBuf.byteLength;
    const framed = new Uint8Array(4 + cipherLen);
    new DataView(framed.buffer).setUint32(0, cipherLen, false);
    framed.set(new Uint8Array(cipherBuf), 4);
    return framed;
  };

  return {
    chunkCount,
    totalEncryptedSize,
    headerBytes,
    saltBase64: bytesToBase64(salt),
    baseIvBase64: bytesToBase64(baseIv),
    encryptChunk,
  };
}

function matchesHeader(bytes: Uint8Array, magic: Uint8Array): boolean {
  if (bytes.byteLength < magic.length) return false;
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

export async function decryptVaultContainer(
  containerBytes: Uint8Array,
  passphrase: string
): Promise<{ payload: Uint8Array; algo: 'gzip' | 'none' }> {
  if (matchesHeader(containerBytes, MAGIC_HEADER_V2)) {
    if (containerBytes.byteLength <= VLT2_HEADER_SIZE) {
      throw new Error('Format kontainer VLT2 tidak valid atau file terpotong.');
    }
    const view = new DataView(
      containerBytes.buffer,
      containerBytes.byteOffset,
      containerBytes.byteLength
    );
    const flags = containerBytes[4];
    const algo: 'gzip' | 'none' = (flags & 0x01) === 0x01 ? 'gzip' : 'none';
    const salt = containerBytes.subarray(9, 25);
    const baseIv = containerBytes.subarray(25, 37);
    const chunkCount = view.getUint32(37, false);

    const key = await deriveAesKey(passphrase, salt);
    const decryptedChunks: Uint8Array[] = [];
    let offset = VLT2_HEADER_SIZE;
    let totalOut = 0;

    for (let i = 0; i < chunkCount; i++) {
      if (offset + 4 > containerBytes.byteLength) {
        throw new Error('Kontainer file terenkripsi terpotong saat dekripsi.');
      }
      const chunkLen = view.getUint32(offset, false);
      offset += 4;
      if (offset + chunkLen > containerBytes.byteLength) {
        throw new Error('Data potongan terenkripsi tidak lengkap.');
      }
      const cipherSlice = containerBytes.subarray(offset, offset + chunkLen);
      offset += chunkLen;

      const chunkIv = buildChunkIv(baseIv, i);
      try {
        const plainBuf = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: toBufferSource(chunkIv) },
          key,
          toBufferSource(cipherSlice)
        );
        const plainChunk = new Uint8Array(plainBuf);
        decryptedChunks.push(plainChunk);
        totalOut += plainChunk.byteLength;
      } catch {
        throw new Error('Dekripsi gagal: kata sandi brankas salah atau data telah dimodifikasi.');
      }
      if (i % 4 === 3) {
        await yieldToUi();
      }
    }

    if (decryptedChunks.length === 1) {
      return { payload: decryptedChunks[0], algo };
    }
    const combined = new Uint8Array(totalOut);
    let writePos = 0;
    for (const chunk of decryptedChunks) {
      combined.set(chunk, writePos);
      writePos += chunk.byteLength;
    }
    return { payload: combined, algo };
  }

  const headerSize = MAGIC_HEADER_V1.length + 1 + SALT_LENGTH + IV_LENGTH;
  if (containerBytes.byteLength <= headerSize) {
    throw new Error('Format kontainer brankas tidak valid atau file terpotong.');
  }

  if (!matchesHeader(containerBytes, MAGIC_HEADER_V1)) {
    throw new Error('File bukan kontainer terenkripsi BrankasDrive yang valid.');
  }

  const flags = containerBytes[4];
  const algo: 'gzip' | 'none' = (flags & 0x01) === 0x01 ? 'gzip' : 'none';
  const salt = containerBytes.subarray(5, 5 + SALT_LENGTH);
  const iv = containerBytes.subarray(5 + SALT_LENGTH, headerSize);
  const ciphertext = containerBytes.subarray(headerSize);

  const key = await deriveAesKey(passphrase, salt);
  try {
    const decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toBufferSource(iv) },
      key,
      toBufferSource(ciphertext)
    );
    return { payload: new Uint8Array(decryptedBuf), algo };
  } catch {
    throw new Error('Dekripsi gagal: kata sandi brankas salah atau data telah dimodifikasi.');
  }
}

export async function createPassphraseCanary(passphrase: string): Promise<{
  canaryCiphertext: string;
  canarySalt: string;
  canaryIv: string;
}> {
  const salt = new Uint8Array(SALT_LENGTH);
  const iv = new Uint8Array(IV_LENGTH);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt);
  const plainBytes = new TextEncoder().encode(CANARY_PLAINTEXT);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toBufferSource(iv) },
    key,
    toBufferSource(plainBytes)
  );

  return {
    canaryCiphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    canarySalt: bytesToBase64(salt),
    canaryIv: bytesToBase64(iv),
  };
}

export async function verifyPassphraseCanary(
  passphrase: string,
  canaryCiphertext: string,
  canarySalt: string,
  canaryIv: string
): Promise<boolean> {
  try {
    const salt = base64ToBytes(canarySalt);
    const iv = base64ToBytes(canaryIv);
    const cipher = base64ToBytes(canaryCiphertext);
    const key = await deriveAesKey(passphrase, salt);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toBufferSource(iv) },
      key,
      toBufferSource(cipher)
    );
    const decoded = new TextDecoder().decode(plainBuf);
    return decoded === CANARY_PLAINTEXT;
  } catch {
    return false;
  }
}

export async function deriveAccountVaultKey(uid: string, email: string): Promise<string> {
  const normalized = `BRANKASDRIVE_ACCOUNT_KEY_V1:${uid.trim()}:${email.trim().toLowerCase()}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  return `BRK1_${bytesToBase64(new Uint8Array(digest))}`;
}

export async function wrapSessionPassphrase(
  passphrase: string,
  accountKey: string
): Promise<string> {
  const salt = new Uint8Array(SALT_LENGTH);
  const iv = new Uint8Array(IV_LENGTH);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);
  const key = await deriveAesKey(accountKey, salt);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toBufferSource(iv) },
    key,
    toBufferSource(new TextEncoder().encode(passphrase))
  );
  return JSON.stringify({
    s: bytesToBase64(salt),
    i: bytesToBase64(iv),
    c: bytesToBase64(new Uint8Array(cipherBuf)),
  });
}

export async function unwrapSessionPassphrase(
  wrappedJson: string,
  accountKey: string
): Promise<string | null> {
  try {
    const parsed = JSON.parse(wrappedJson) as { s?: string; i?: string; c?: string };
    if (!parsed.s || !parsed.i || !parsed.c) return null;
    const salt = base64ToBytes(parsed.s);
    const iv = base64ToBytes(parsed.i);
    const cipher = base64ToBytes(parsed.c);
    const key = await deriveAesKey(accountKey, salt);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toBufferSource(iv) },
      key,
      toBufferSource(cipher)
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}
