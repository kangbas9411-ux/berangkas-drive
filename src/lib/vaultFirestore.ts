import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  CardColorKey,
  CardIconKey,
  emailToInviteId,
  FileCategory,
  MemberInviteRecord,
  MemberRecord,
  OWNER_EMAIL,
  VAULT_LIMITS,
  VaultCardRecord,
  VaultConfigRecord,
  VaultFileRecord,
} from '../types/vault';
import { db, handleFirestoreError, OperationType } from './firebase';

export function isOwnerEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === OWNER_EMAIL);
}

export async function syncMemberOnLogin(user: User): Promise<MemberRecord> {
  const email = (user.email || '').trim().toLowerCase();
  const displayName = (user.displayName || email.split('@')[0] || 'Pengguna').slice(
    0,
    VAULT_LIMITS.maxDisplayNameLength
  );
  const photoURL = (user.photoURL || '').slice(0, VAULT_LIMITS.maxPhotoUrlLength);
  const memberPath = `members/${user.uid}`;
  const memberRef = doc(db, 'members', user.uid);

  try {
    const existingSnap = await getDoc(memberRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as MemberRecord;
      if (existingData.displayName !== displayName || existingData.photoURL !== photoURL) {
        await updateDoc(memberRef, {
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        });
      }
      return {
        ...existingData,
        displayName,
        photoURL,
      };
    }

    const owner = isOwnerEmail(email);
    let initialEnabled = owner;

    if (!owner && email) {
      const inviteId = emailToInviteId(email);
      try {
        const inviteSnap = await getDoc(doc(db, 'memberInvites', inviteId));
        if (inviteSnap.exists()) {
          const inviteData = inviteSnap.data() as MemberInviteRecord;
          initialEnabled = Boolean(inviteData.enabled);
        }
      } catch {
        initialEnabled = false;
      }
    }

    const payload = {
      uid: user.uid,
      email,
      displayName,
      photoURL,
      role: owner ? 'owner' : 'member',
      enabled: initialEnabled,
      requestedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(memberRef, payload);
    return {
      ...payload,
      role: owner ? 'owner' : 'member',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, memberPath);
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

export async function createVaultFileRecord(
  record: Omit<VaultFileRecord, 'createdAt' | 'updatedAt'> & {
    cardId: string;
    entryKind: 'file' | 'url' | 'html' | 'note';
  }
): Promise<void> {
  const path = `vaultFiles/${record.fileId}`;
  try {
    await setDoc(doc(db, 'vaultFiles', record.fileId), {
      ...record,
      originalName: record.originalName.slice(0, VAULT_LIMITS.maxFileNameLength),
      mimeType: (record.mimeType || 'application/octet-stream').slice(0, VAULT_LIMITS.maxMimeTypeLength),
      driveFileId: record.driveFileId.slice(0, VAULT_LIMITS.maxDriveIdLength),
      driveFileName: record.driveFileName.slice(0, VAULT_LIMITS.maxDriveIdLength),
      driveFolderId: record.driveFolderId.slice(0, VAULT_LIMITS.maxDriveIdLength),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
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
