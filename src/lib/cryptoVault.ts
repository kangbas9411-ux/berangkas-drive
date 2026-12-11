import { gzipSync, gunzipSync } from 'fflate';

const MAGIC_HEADER = new Uint8Array([0x56, 0x4c, 0x54, 0x31]); // "VLT1"
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const PBKDF2_ITERATIONS = 200_000;
const CANARY_PLAINTEXT = 'BRANKASDRIVE_CANARY_V1';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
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

export async function computeSha256Hex(data: Uint8Array): Promise<string> {
  const digestBuffer = await crypto.subtle.digest('SHA-256', toArrayBuffer(data));
  const hashArray = new Uint8Array(digestBuffer);
  return Array.from(hashArray, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function compressLossless(data: Uint8Array): { payload: Uint8Array; algo: 'gzip' | 'none' } {
  const gzipped = gzipSync(data, { level: 9 });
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
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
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
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(compressedPayload)
  );
  const ciphertext = new Uint8Array(ciphertextBuf);

  const headerSize = MAGIC_HEADER.length + 1 + SALT_LENGTH + IV_LENGTH;
  const container = new Uint8Array(headerSize + ciphertext.byteLength);
  container.set(MAGIC_HEADER, 0);
  container[4] = algo === 'gzip' ? 0x01 : 0x00;
  container.set(salt, 5);
  container.set(iv, 5 + SALT_LENGTH);
  container.set(ciphertext, headerSize);

  return container;
}

export async function decryptVaultContainer(
  containerBytes: Uint8Array,
  passphrase: string
): Promise<{ payload: Uint8Array; algo: 'gzip' | 'none' }> {
  const headerSize = MAGIC_HEADER.length + 1 + SALT_LENGTH + IV_LENGTH;
  if (containerBytes.byteLength <= headerSize) {
    throw new Error('Format kontainer brankas tidak valid atau file terpotong.');
  }

  for (let i = 0; i < MAGIC_HEADER.length; i++) {
    if (containerBytes[i] !== MAGIC_HEADER[i]) {
      throw new Error('File bukan kontainer terenkripsi BrankasDrive yang valid.');
    }
  }

  const flags = containerBytes[4];
  const algo: 'gzip' | 'none' = (flags & 0x01) === 0x01 ? 'gzip' : 'none';
  const salt = containerBytes.slice(5, 5 + SALT_LENGTH);
  const iv = containerBytes.slice(5 + SALT_LENGTH, headerSize);
  const ciphertext = containerBytes.slice(headerSize);

  const key = await deriveAesKey(passphrase, salt);
  try {
    const decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext)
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
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plainBytes)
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
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(cipher)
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
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(new TextEncoder().encode(passphrase))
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
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(cipher)
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}
