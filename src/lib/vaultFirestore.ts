import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import {
  ADMIN_EMAILS,
  AppSettingsRecord,
  CardColorKey,
  CardIconKey,
  DEFAULT_APP_SETTINGS,
  emailToInviteId,
  FileCategory,
  MemberInviteRecord,
  MemberRecord,
  VAULT_LIMITS,
  VaultCardRecord,
  VaultConfigRecord,
  VaultFileRecord,
} from '../types/vault';
import { db, handleFirestoreError, OperationType } from './firebase';

export function isOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export async function syncMemberOnLogin(
  user: User,
  options?: {
    recordAttempt?: boolean;
    driveConnected?: boolean;
    driveEmail?: string;
  }
): Promise<MemberRecord> {
  const email = (user.email || '').trim().toLowerCase();
  const displayName = (user.displayName || email.split('@')[0] || 'Pengguna').slice(
    0,
    VAULT_LIMITS.maxDisplayNameLength
  );
  const photoURL = (user.photoURL || '').slice(0, VAULT_LIMITS.maxPhotoUrlLength);
  const memberPath = `members/${user.uid}`;
  const memberRef = doc(db, 'members', user.uid);
  const normalizedDriveEmail = (options?.driveEmail || email)
    .trim()
    .toLowerCase()
    .slice(0, VAULT_LIMITS.maxEmailLength);

  try {
    const owner = isOwnerEmail(email);
    const existingSnap = await getDoc(memberRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as MemberRecord;
      const needsAdminPromotion = owner && (existingData.role !== 'owner' || !existingData.enabled);
      const needsProfileUpdate =
        existingData.displayName !== displayName || existingData.photoURL !== photoURL;
      const needsDriveConnect = Boolean(options?.driveConnected && !existingData.driveConnected);
      const shouldRecordAttempt = Boolean(options?.recordAttempt || !existingData.lastLoginAt);
      const nextAttempts = shouldRecordAttempt
        ? Math.min(
            1000000,
            typeof existingData.loginAttempts === 'number' && existingData.loginAttempts >= 1
              ? existingData.lastLoginAt
                ? existingData.loginAttempts + 1
                : existingData.loginAttempts
              : 1
          )
        : existingData.loginAttempts;

      if (needsAdminPromotion || needsProfileUpdate || needsDriveConnect || shouldRecordAttempt) {
        const patch: Record<string, unknown> = {
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        };
        if (needsAdminPromotion) {
          patch.role = 'owner';
          patch.enabled = true;
        }
        if (needsDriveConnect) {
          patch.driveConnected = true;
          patch.driveConnectedAt = serverTimestamp();
          patch.driveEmail = normalizedDriveEmail;
        }
        if (shouldRecordAttempt) {
          patch.lastLoginAt = serverTimestamp();
          patch.loginAttempts = nextAttempts;
        }

        await updateDoc(memberRef, patch);
        return {
          ...existingData,
          role: needsAdminPromotion ? 'owner' : existingData.role,
          enabled: needsAdminPromotion ? true : existingData.enabled,
          displayName,
          photoURL,
          driveConnected: needsDriveConnect ? true : existingData.driveConnected,
          driveEmail: needsDriveConnect ? normalizedDriveEmail : existingData.driveEmail,
          loginAttempts: nextAttempts,
        };
      }

      return {
        ...existingData,
        displayName,
        photoURL,
      };
    }

    let initialEnabled = owner;

    if (!owner && email) {
      const inviteId = emailToInviteId(email);
      try {
        const inviteSnap = await getDoc(doc(db, 'memberInvites', inviteId));
        if (inviteSnap.exists()) {
          const inviteData = inviteSnap.data() as MemberInviteRecord;
          initialEnabled = inviteData.enabled === true;
        }
      } catch {
        initialEnabled = false;
      }
    }

    const driveConnected = Boolean(options?.driveConnected);
    const payload: Record<string, unknown> = {
      uid: user.uid,
      email,
      displayName,
      photoURL,
      role: owner ? 'owner' : 'member',
      enabled: initialEnabled,
      requestedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
      loginAttempts: 1,
      driveConnected,
      driveEmail: driveConnected ? normalizedDriveEmail : '',
    };
    if (driveConnected) {
      payload.driveConnectedAt = serverTimestamp();
    }

    await setDoc(memberRef, payload);
    return {
      uid: user.uid,
      email,
      displayName,
      photoURL,
      role: owner ? 'owner' : 'member',
      enabled: initialEnabled,
      requestedAt: payload.requestedAt,
      updatedAt: payload.updatedAt,
      lastLoginAt: payload.lastLoginAt,
      loginAttempts: 1,
      driveConnected,
      driveConnectedAt: driveConnected ? payload.driveConnectedAt : undefined,
      driveEmail: driveConnected ? normalizedDriveEmail : '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, memberPath);
  }
}

export async function markMemberDriveConnected(
  uid: string,
  driveEmail: string
): Promise<void> {
  const path = `members/${uid}`;
  const normalizedDriveEmail = driveEmail
    .trim()
    .toLowerCase()
    .slice(0, VAULT_LIMITS.maxEmailLength);
  try {
    const memberRef = doc(db, 'members', uid);
    const snap = await getDoc(memberRef);
    if (!snap.exists()) return;
    const data = snap.data() as MemberRecord;
    if (data.driveConnected && data.driveEmail === normalizedDriveEmail) {
      return;
    }
    await updateDoc(memberRef, {
      driveConnected: true,
      driveConnectedAt: serverTimestamp(),
      driveEmail: normalizedDriveEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeOwnMember(
  uid: string,
  onChange: (member: MemberRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `members/${uid}`;
  return onSnapshot(
    doc(db, 'members', uid),
    (snap) => {
      onChange(snap.exists() ? (snap.data() as MemberRecord) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function subscribeAllMembers(
  onChange: (members: MemberRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'members';
  const q = query(collection(db, 'members'), orderBy('requestedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as MemberRecord);
      onChange(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function subscribeMemberInvites(
  onChange: (invites: MemberInviteRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'memberInvites';
  const q = query(collection(db, 'memberInvites'), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as MemberInviteRecord);
      onChange(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function toggleMemberAccess(
  member: MemberRecord,
  nextEnabled: boolean
): Promise<void> {
  const path = `members/${member.uid}`;
  try {
    await updateDoc(doc(db, 'members', member.uid), {
      enabled: nextEnabled,
      updatedAt: serverTimestamp(),
    });

    const inviteId = emailToInviteId(member.email);
    const inviteRef = doc(db, 'memberInvites', inviteId);
    const inviteSnap = await getDoc(inviteRef);
    if (inviteSnap.exists()) {
      await updateDoc(inviteRef, {
        enabled: nextEnabled,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeMemberRecord(memberUid: string, email: string): Promise<void> {
  const path = `members/${memberUid}`;
  try {
    await deleteDoc(doc(db, 'members', memberUid));
    const inviteId = emailToInviteId(email);
    const inviteRef = doc(db, 'memberInvites', inviteId);
    const inviteSnap = await getDoc(inviteRef);
    if (inviteSnap.exists()) {
      await deleteDoc(inviteRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertMemberInvite(
  ownerUid: string,
  emailInput: string,
  noteInput: string,
  enabled: boolean,
  existingMembers: MemberRecord[]
): Promise<void> {
  const email = emailInput.trim().toLowerCase().slice(0, VAULT_LIMITS.maxEmailLength);
  const note = noteInput.trim().slice(0, VAULT_LIMITS.maxNoteLength);
  const inviteId = emailToInviteId(email);
  const path = `memberInvites/${inviteId}`;

  try {
    const inviteRef = doc(db, 'memberInvites', inviteId);
    const inviteSnap = await getDoc(inviteRef);
    if (inviteSnap.exists()) {
      await updateDoc(inviteRef, {
        enabled,
        note,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(inviteRef, {
        inviteId,
        email,
        note,
        enabled,
        createdByUid: ownerUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const matchingMember = existingMembers.find((m) => m.email.toLowerCase() === email);
    if (matchingMember && matchingMember.role !== 'owner') {
      await updateDoc(doc(db, 'members', matchingMember.uid), {
        enabled,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleInviteAccess(
  invite: MemberInviteRecord,
  nextEnabled: boolean,
  existingMembers: MemberRecord[]
): Promise<void> {
  const path = `memberInvites/${invite.inviteId}`;
  try {
    await updateDoc(doc(db, 'memberInvites', invite.inviteId), {
      enabled: nextEnabled,
      updatedAt: serverTimestamp(),
    });
    const matchingMember = existingMembers.find(
      (m) => m.email.toLowerCase() === invite.email.toLowerCase()
    );
    if (matchingMember && matchingMember.role !== 'owner') {
      await updateDoc(doc(db, 'members', matchingMember.uid), {
        enabled: nextEnabled,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInviteRecord(inviteId: string): Promise<void> {
  const path = `memberInvites/${inviteId}`;
  try {
    await deleteDoc(doc(db, 'memberInvites', inviteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeVaultCards(
  ownerUid: string,
  onChange: (cards: VaultCardRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'vaultCards';
  const q = query(collection(db, 'vaultCards'), where('ownerUid', '==', ownerUid));
  return onSnapshot(
    q,
    (snap) => {
      const cards = snap.docs.map((d) => d.data() as VaultCardRecord);
      cards.sort((a, b) => {
        const toMs = (val: unknown) => {
          if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
            return (val as { toMillis: () => number }).toMillis();
          }
          return 0;
        };
        return toMs(a.createdAt) - toMs(b.createdAt);
      });
      onChange(cards);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function createVaultCardRecord(
  cardId: string,
  ownerUid: string,
  name: string,
  description: string,
  icon: CardIconKey,
  color: CardColorKey
): Promise<void> {
  const path = `vaultCards/${cardId}`;
  try {
    await setDoc(doc(db, 'vaultCards', cardId), {
      cardId,
      ownerUid,
      name: name.trim().slice(0, VAULT_LIMITS.maxCardNameLength),
      description: description.trim().slice(0, VAULT_LIMITS.maxCardDescLength),
      icon,
      color,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVaultCardRecord(
  cardId: string,
  name: string,
  description: string,
  icon: CardIconKey,
  color: CardColorKey
): Promise<void> {
  const path = `vaultCards/${cardId}`;
  try {
    await updateDoc(doc(db, 'vaultCards', cardId), {
      name: name.trim().slice(0, VAULT_LIMITS.maxCardNameLength),
      description: description.trim().slice(0, VAULT_LIMITS.maxCardDescLength),
      icon,
      color,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVaultCardRecord(cardId: string): Promise<void> {
  const path = `vaultCards/${cardId}`;
  try {
    await deleteDoc(doc(db, 'vaultCards', cardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeVaultFiles(
  ownerUid: string,
  onChange: (files: VaultFileRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'vaultFiles';
  const q = query(collection(db, 'vaultFiles'), where('ownerUid', '==', ownerUid));
  return onSnapshot(
    q,
    (snap) => {
      const files = snap.docs.map((d) => d.data() as VaultFileRecord);
      files.sort((a, b) => {
        const toMs = (val: unknown) => {
          if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
            return (val as { toMillis: () => number }).toMillis();
          }
          return 0;
        };
        return toMs(b.createdAt) - toMs(a.createdAt);
      });
      onChange(files);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function hasAnyVaultFiles(ownerUid: string): Promise<boolean> {
  try {
    const q = query(collection(db, 'vaultFiles'), where('ownerUid', '==', ownerUid), limit(1));
    const snap = await getDocs(q);
    return !snap.empty;
  } catch {
    return true;
  }
}

export async function createVaultFileRecord(
  record: Omit<VaultFileRecord, 'createdAt' | 'updatedAt'> & {
    cardId: string;
    entryKind: 'file' | 'url' | 'html' | 'note';
  }
): Promise<void> {
  const path = `vaultFiles/${record.fileId}`;
  try {
    const payload: Record<string, unknown> = {
      fileId: record.fileId,
      ownerUid: record.ownerUid,
      ownerEmail: record.ownerEmail.trim().toLowerCase(),
      cardId: record.cardId,
      entryKind: record.entryKind,
      driveFileId: record.driveFileId.slice(0, VAULT_LIMITS.maxDriveIdLength),
      driveFileName: record.driveFileName.slice(0, VAULT_LIMITS.maxDriveIdLength),
      driveFolderId: record.driveFolderId.slice(0, VAULT_LIMITS.maxDriveIdLength),
      originalName: record.originalName.slice(0, VAULT_LIMITS.maxFileNameLength),
      mimeType: (record.mimeType || 'application/octet-stream').slice(
        0,
        VAULT_LIMITS.maxMimeTypeLength
      ),
      category: record.category,
      originalSize: record.originalSize,
      compressedSize: record.compressedSize,
      encryptedSize: record.encryptedSize,
      compressionAlgo: record.compressionAlgo,
      encryptionAlgo: record.encryptionAlgo,
      sha256: record.sha256,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (record.storageProvider) {
      payload.storageProvider = record.storageProvider;
    }
    if (record.inlineCiphertext) {
      if (record.inlineCiphertext.length > VAULT_LIMITS.maxInlineCiphertextLength) {
        throw new Error('Ukuran data inline melebihi batas Brankas Cloud (750 KB).');
      }
      payload.inlineCiphertext = record.inlineCiphertext;
    }
    if (
      record.encryptedThumb &&
      record.encryptedThumb.length >= 1 &&
      record.encryptedThumb.length <= VAULT_LIMITS.maxEncryptedThumbLength
    ) {
      payload.encryptedThumb = record.encryptedThumb;
    }

    await setDoc(doc(db, 'vaultFiles', record.fileId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveVaultFileThumb(fileId: string, encryptedThumb: string): Promise<void> {
  if (!encryptedThumb || encryptedThumb.length > VAULT_LIMITS.maxEncryptedThumbLength) {
    return;
  }
  const path = `vaultFiles/${fileId}`;
  try {
    await updateDoc(doc(db, 'vaultFiles', fileId), {
      encryptedThumb,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateVaultFileMeta(
  fileId: string,
  originalName: string,
  category: FileCategory,
  cardId: string
): Promise<void> {
  const path = `vaultFiles/${fileId}`;
  try {
    await updateDoc(doc(db, 'vaultFiles', fileId), {
      originalName: originalName.trim().slice(0, VAULT_LIMITS.maxFileNameLength),
      category,
      cardId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVaultFileRecord(fileId: string): Promise<void> {
  const path = `vaultFiles/${fileId}`;
  try {
    await deleteDoc(doc(db, 'vaultFiles', fileId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function getVaultConfig(uid: string): Promise<VaultConfigRecord | null> {
  const path = `vaultConfig/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'vaultConfig', uid));
    return snap.exists() ? (snap.data() as VaultConfigRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveVaultConfig(
  uid: string,
  canaryCiphertext: string,
  canarySalt: string,
  canaryIv: string,
  driveFolderId: string
): Promise<void> {
  const path = `vaultConfig/${uid}`;
  try {
    const ref = doc(db, 'vaultConfig', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        canaryCiphertext,
        canarySalt,
        canaryIv,
        driveFolderId,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        canaryCiphertext,
        canarySalt,
        canaryIv,
        driveFolderId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function normalizeAppSettings(raw?: Partial<AppSettingsRecord> | null): AppSettingsRecord {
  const d = DEFAULT_APP_SETTINGS;
  return {
    settingId: 'public',
    brandTitle: (raw?.brandTitle || d.brandTitle).trim().slice(0, VAULT_LIMITS.maxBrandTitleLength) || d.brandTitle,
    heroBadge: (raw?.heroBadge || d.heroBadge).trim().slice(0, VAULT_LIMITS.maxHeroBadgeLength) || d.heroBadge,
    heroTitle: (raw?.heroTitle || d.heroTitle).trim().slice(0, VAULT_LIMITS.maxHeroTitleLength) || d.heroTitle,
    heroSubtitle: (raw?.heroSubtitle || d.heroSubtitle).trim().slice(0, VAULT_LIMITS.maxHeroSubtitleLength) || d.heroSubtitle,
    feature4Badge: (raw?.feature4Badge || d.feature4Badge).trim().slice(0, 80) || d.feature4Badge,
    feature4Title: (raw?.feature4Title || d.feature4Title).trim().slice(0, VAULT_LIMITS.maxFeatureTitleLength) || d.feature4Title,
    feature4Desc: (raw?.feature4Desc || d.feature4Desc).trim().slice(0, VAULT_LIMITS.maxFeatureDescLength) || d.feature4Desc,
    footerText: (raw?.footerText || d.footerText).trim().slice(0, VAULT_LIMITS.maxFooterTextLength) || d.footerText,
    defaultCardLayout: raw?.defaultCardLayout === 'list' ? 'list' : 'grid',
    landingLayout:
      raw?.landingLayout === 'split-left' || raw?.landingLayout === 'centered'
        ? raw.landingLayout
        : 'split-right',
    gridColumns: raw?.gridColumns === '2' ? '2' : '3',
    updatedByUid: raw?.updatedByUid || 'system',
    updatedAt: raw?.updatedAt,
  };
}

export function subscribeAppSettings(
  onChange: (settings: AppSettingsRecord) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'appSettings', 'public'),
    (snap) => {
      onChange(normalizeAppSettings(snap.exists() ? (snap.data() as Partial<AppSettingsRecord>) : null));
    },
    () => {
      onChange(normalizeAppSettings(null));
    }
  );
}

export async function saveAppSettings(
  adminUid: string,
  draft: Omit<AppSettingsRecord, 'settingId' | 'updatedByUid' | 'updatedAt'>
): Promise<void> {
  const path = 'appSettings/public';
  const ref = doc(db, 'appSettings', 'public');
  const normalized = normalizeAppSettings({ ...draft, settingId: 'public', updatedByUid: adminUid });
  try {
    const snap = await getDoc(ref);
    const payload = {
      settingId: 'public',
      brandTitle: normalized.brandTitle,
      heroBadge: normalized.heroBadge,
      heroTitle: normalized.heroTitle,
      heroSubtitle: normalized.heroSubtitle,
      feature4Badge: normalized.feature4Badge,
      feature4Title: normalized.feature4Title,
      feature4Desc: normalized.feature4Desc,
      footerText: normalized.footerText,
      defaultCardLayout: normalized.defaultCardLayout,
      landingLayout: normalized.landingLayout,
      gridColumns: normalized.gridColumns,
      updatedByUid: adminUid,
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
