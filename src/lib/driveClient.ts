import { DriveStorageQuota } from '../types/vault';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const VAULT_FOLDER_NAME = 'BrankasDrive Vault';

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Sesi izin Google Drive berakhir. Silakan hubungkan ulang akun Google Anda.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

async function parseDriveError(res: Response): Promise<never> {
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  let detail = `Google Drive HTTP ${res.status}`;
  try {
    const body = await res.json();
    if (body?.error?.message) {
      detail = body.error.message;
    }
  } catch {
    // ignore JSON parse failure
  }
  throw new Error(detail);
}

export async function ensureVaultFolder(accessToken: string, existingFolderId?: string): Promise<string> {
  if (existingFolderId) {
    const checkRes = await fetch(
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
        return folderMeta.id;
      }
    }
  }

  // Search for existing BrankasDrive Vault folder created by this app
  const query = encodeURIComponent(
    `name = '${VAULT_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await fetch(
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
  const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id`, {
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
}

export async function uploadEncryptedBlobToDrive(
  accessToken: string,
  folderId: string,
  driveFileName: string,
  encryptedBytes: Uint8Array,
  onProgress?: (percent: number) => void
): Promise<{ id: string; name: string; size: number }> {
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

  const body = new Uint8Array(part1.byteLength + encryptedBytes.byteLength + part3.byteLength);
  body.set(part1, 0);
  body.set(encryptedBytes, part1.byteLength);
  body.set(part3, part1.byteLength + encryptedBytes.byteLength);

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
            size: Number(parsed.size || encryptedBytes.byteLength),
          });
        } catch {
          reject(new Error('Respon unggahan Google Drive tidak valid.'));
        }
      } else {
        let msg = `Gagal mengunggah ke Google Drive (HTTP ${xhr.status})`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed?.error?.message) msg = parsed.error.message;
        } catch {
          // ignore
        }
        reject(new Error(msg));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Koneksi jaringan terputus saat mengunggah ke Google Drive.'));
    };

    xhr.send(body);
  });
}

export async function downloadEncryptedBlobFromDrive(
  accessToken: string,
  driveFileId: string
): Promise<Uint8Array> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    await parseDriveError(res);
  }
  const buffer = await res.arrayBuffer();
  return new Uint8Array(buffer);
}

export async function deleteDriveFile(accessToken: string, driveFileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) {
    return;
  }
  if (!res.ok) {
    await parseDriveError(res);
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
