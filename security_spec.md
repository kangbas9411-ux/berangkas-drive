# Security Specification — BrankasDrive

## 1. Data Invariants
1. **Owner Sovereignty**: Only the verified admins (`kangbas9411@gmail.com` and `tomyabdy@gmail.com`) can list all members, list all invites, create/update/delete `memberInvites`, toggle `members/{uid}.enabled` (ON/OFF), delete member records, or write `appSettings/public`.
2. **No Unauthorized Privilege Escalation or Invite Override**: A non-owner user creating `members/{uid}` on first login cannot set `role: 'owner'` and cannot set `enabled: true` if an existing `memberInvites/{emailKey}` document explicitly sets `enabled: false` for their verified email. Once created, a member cannot delete their record or modify their own `enabled` status.
3. **Synchronous Access Revocation**: When the owner sets `members/{uid}.enabled = false`, `isActiveAccess()` immediately fails on all subsequent `get`, `create`, `update`, and `delete` operations on `vaultFiles` and `vaultConfig`.
4. **Strict Ownership & Immutability**: Users can only read/write `vaultFiles` and `vaultConfig` where `ownerUid == request.auth.uid` (or `uid == request.auth.uid`), and `ownerUid`, `ownerEmail`, `uid`, `fileId`, `driveFileId`, `sha256`, and `createdAt` are immutable after creation.
5. **PII Isolation**: Member email addresses in `members` and `memberInvites` can never be listed by non-owners; non-owners can only `get` their own `members/{uid}` or `memberInvites/{ownEmailKey}` document.
6. **Temporal & Volumetric Integrity**: All `createdAt`/`requestedAt`/`updatedAt` timestamps must equal `request.time`, all strings/IDs are bounded by `maxLength`, and `sha256` must match `^[a-f0-9]{64}$`.
7. **Bounded Inline Cloud Payload**: Optional `storageProvider` must be one of `['drive', 'firestore', 'both']` and optional `inlineCiphertext` must be a string at most `750000` bytes (under Firestore's 1 MiB document ceiling) and immutable after creation.
8. **Bounded & Write-Once Encrypted Thumbnails**: Optional `encryptedThumb` must be a non-empty AES-256-GCM Base64 string at most `65536` characters and, once set on a `vaultFiles` document, cannot be overwritten or deleted via update.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Spoof**: User with `email: "kangbas9411@gmail.com"` and `email_verified: false` attempts to list `members` -> `PERMISSION_DENIED`.
2. **Pre-Blocked Member Self-Enable Bypass**: Non-owner user whose `memberInvites/{emailKey}` has `enabled: false` creates `members/{uid}` with `enabled: true` -> `PERMISSION_DENIED`.
3. **Self-Owner Escalation**: Non-owner user creates `members/{uid}` with `role: "owner"` -> `PERMISSION_DENIED`.
4. **Member Toggle Bypass**: Non-owner user updates their own `members/{uid}` with `{ enabled: true, updatedAt: request.time }` -> `PERMISSION_DENIED`.
5. **Ghost Field Shadow Update**: Authenticated active member updates `vaultFiles/{id}` adding `{ isAdminBypass: true }` -> `PERMISSION_DENIED`.
6. **Disabled Member Upload**: Disabled member (`enabled: false`) attempts to create a `vaultFiles/{id}` document -> `PERMISSION_DENIED`.
7. **Disabled Member Single Read**: Disabled member (`enabled: false`) attempts `get` on their existing `vaultFiles/{id}` -> `PERMISSION_DENIED`.
8. **Cross-User Vault Read**: Active member attempts `get` on another user's `vaultFiles/{otherId}` -> `PERMISSION_DENIED`.
9. **ID Poisoning Attack**: Active member attempts to create `vaultFiles/` with a 300-character invalid ID containing `../` -> `PERMISSION_DENIED`.
10. **Forged Timestamp Injection**: Active member creates `vaultFiles/{id}` with backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
11. **Immutable Hash Tampering**: Active member updates `vaultFiles/{id}` trying to alter `sha256` or `driveFileId` -> `PERMISSION_DENIED`.
12. **Member PII Scraping**: Active non-owner member attempts `list` on `members` or `memberInvites` -> `PERMISSION_DENIED`.
13. **Non-Admin Settings Tampering**: Non-owner active member attempts `update` on `appSettings/public` -> `PERMISSION_DENIED`.
14. **Oversized Inline Ciphertext Attack**: Active member creates `vaultFiles/{id}` with `inlineCiphertext` > 750,000 characters or unknown `storageProvider` -> `PERMISSION_DENIED`.
15. **Oversized or Overwritten Thumbnail Attack**: Active member creates `vaultFiles/{id}` with `encryptedThumb` > 65,536 characters or overwrites an existing `encryptedThumb` -> `PERMISSION_DENIED`.
