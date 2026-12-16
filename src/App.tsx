/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  getCachedAccessToken,
  getGoogleSignInErrorInfo,
  googleSignIn,
  GoogleSignInResult,
  initAuth,
  logout,
  refreshDriveToken,
} from './lib/firebase';
import {
  createPassphraseCanary,
  deriveAccountVaultKey,
  unwrapSessionPassphrase,
  verifyPassphraseCanary,
  wrapSessionPassphrase,
} from './lib/cryptoVault';
import { ensureVaultFolder, fetchDriveQuota, flushPendingDriveDeletes } from './lib/driveClient';
import {
  getVaultConfig,
  hasAnyVaultFiles,
  isOwnerEmail,
  markMemberDriveConnected,
  saveVaultConfig,
  subscribeAllMembers,
  subscribeAppSettings,
  subscribeMemberInvites,
  subscribeOwnMember,
  subscribeVaultCards,
  subscribeVaultFiles,
  syncMemberOnLogin,
} from './lib/vaultFirestore';
import {
  AppSettingsRecord,
  DEFAULT_APP_SETTINGS,
  DriveStorageQuota,
  MemberInviteRecord,
  MemberRecord,
  VaultCardRecord,
  VaultConfigRecord,
  VaultFileRecord,
} from './types/vault';
import { ErrorBoundary } from './components/ErrorBoundary';
import { VaultBootScreen } from './components/VaultBootScreen';
import { VaultDashboard } from './components/VaultDashboard';

function BrankasApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [memberRecord, setMemberRecord] = useState<MemberRecord | null>(null);
  const [memberLoading, setMemberLoading] = useState(false);
  const [memberResolvedUid, setMemberResolvedUid] = useState<string | null>(null);

  const [files, setFiles] = useState<VaultFileRecord[]>([]);
  const [filesLoading, setFilesLoading] = useState(true);
  const [filesResolvedUid, setFilesResolvedUid] = useState<string | null>(null);
  const [customCards, setCustomCards] = useState<VaultCardRecord[]>([]);

  const [allMembers, setAllMembers] = useState<MemberRecord[]>([]);
  const [invites, setInvites] = useState<MemberInviteRecord[]>([]);

  const [vaultConfig, setVaultConfig] = useState<VaultConfigRecord | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [passphrase, setPassphrase] = useState<string | null>(null);
  const pendingPassphraseRef = useRef<string | null>(null);
  const isSigningInRef = useRef(false);
  const [driveQuota, setDriveQuota] = useState<DriveStorageQuota | null>(null);
  const [driveMemoryConnected, setDriveMemoryConnected] = useState(false);
  const [driveMemoryEmail, setDriveMemoryEmail] = useState('');
  const [externalError, setExternalError] = useState<string | null>(null);
  const justSignedInUidRef = useRef<string | null>(null);
  const resolvingFolderUidRef = useRef<string | null>(null);
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    try {
      return localStorage.getItem('brankas_theme_mode') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [appSettings, setAppSettings] = useState<AppSettingsRecord>({
    ...DEFAULT_APP_SETTINGS,
    updatedByUid: 'system',
  });
  const [startupQrisDismissed, setStartupQrisDismissed] = useState(false);
  const [resetDeepLinkOpen, setResetDeepLinkOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('resetVault') === '1' || params.get('mode') === 'resetPassword';
  });

  const readDriveMemory = useCallback((uid: string): { connected: boolean; email: string; folderId: string } | null => {
    try {
      const raw = localStorage.getItem(`brankas_drive_mem_${uid}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { connected?: boolean; email?: string; folderId?: string };
      if (!parsed.connected) return null;
      return {
        connected: true,
        email: (parsed.email || '').trim().toLowerCase(),
        folderId: parsed.folderId || '',
      };
    } catch {
      return null;
    }
  }, []);

  const writeDriveMemory = useCallback((uid: string, email: string, folderId = '') => {
    const normalizedEmail = email.trim().toLowerCase();
    setDriveMemoryConnected(true);
    if (normalizedEmail) {
      setDriveMemoryEmail(normalizedEmail);
    }
    try {
      const prevRaw = localStorage.getItem(`brankas_drive_mem_${uid}`);
      const prev = prevRaw
        ? (JSON.parse(prevRaw) as { folderId?: string; email?: string })
        : {};
      localStorage.setItem(
        `brankas_drive_mem_${uid}`,
        JSON.stringify({
          connected: true,
          email: normalizedEmail || prev.email || '',
          folderId: folderId || prev.folderId || '',
          updatedAtMs: Date.now(),
        })
      );
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('brankas_theme_mode', themeMode);
    } catch {
      // ignore storage errors
    }
  }, [themeMode]);

  useEffect(() => {
    const unsub = subscribeAppSettings((nextSettings) => {
      setAppSettings(nextSettings);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        if (isSigningInRef.current) return;
        setUser(authedUser);
        setAccessToken(token ?? getCachedAccessToken());
        setMemberLoading(true);
        setAuthReady(true);
      },
      () => {
        if (isSigningInRef.current) return;
        setUser(null);
        setAccessToken(null);
        setMemberRecord(null);
        setMemberLoading(false);
        setMemberResolvedUid(null);
        setFiles([]);
        setFilesResolvedUid(null);
        setCustomCards([]);
        setAllMembers([]);
        setInvites([]);
        setVaultConfig(null);
        setConfigLoaded(false);
        setPassphrase(null);
        pendingPassphraseRef.current = null;
        setDriveQuota(null);
        setDriveMemoryConnected(false);
        setDriveMemoryEmail('');
        setExternalError(null);
        setAuthReady(true);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    let unsubOwn: (() => void) | undefined;

    const existingLocalMem = readDriveMemory(user.uid);
    if (existingLocalMem) {
      setDriveMemoryConnected(true);
      setDriveMemoryEmail(existingLocalMem.email || user.email || '');
    } else {
      setDriveMemoryConnected(false);
      setDriveMemoryEmail('');
    }

    const sessionPingKey = `brankas_session_ping_${user.uid}`;
    let shouldRecordAttempt = justSignedInUidRef.current === user.uid;
    justSignedInUidRef.current = null;
    if (!shouldRecordAttempt) {
      try {
        if (!sessionStorage.getItem(sessionPingKey)) {
          shouldRecordAttempt = true;
          sessionStorage.setItem(sessionPingKey, '1');
        }
      } catch {
        // ignore sessionStorage issues
      }
    } else {
      try {
        sessionStorage.setItem(sessionPingKey, '1');
      } catch {
        // ignore
      }
    }

    const activeToken = getCachedAccessToken();
    setMemberLoading(true);
    syncMemberOnLogin(user, {
      recordAttempt: shouldRecordAttempt,
      driveConnected: Boolean(activeToken),
      driveEmail: user.email || '',
    })
      .then((initialRecord) => {
        if (!active) return;
        setMemberRecord(initialRecord);
        if (initialRecord.driveConnected) {
          writeDriveMemory(user.uid, initialRecord.driveEmail || user.email || '', '');
        }
        setMemberResolvedUid(user.uid);
        setMemberLoading(false);

        unsubOwn = subscribeOwnMember(user.uid, (liveMember) => {
          if (!active) return;
          if (liveMember) {
            setMemberRecord(liveMember);
            if (liveMember.driveConnected) {
              writeDriveMemory(user.uid, liveMember.driveEmail || user.email || '', '');
            }
            if (!liveMember.enabled && !isOwnerEmail(user.email)) {
              setPassphrase(null);
            }
          }
        });
      })
      .catch((err) => {
        if (!active) return;
        setAuthError(err instanceof Error ? err.message : 'Gagal memuat profil anggota.');
        setMemberResolvedUid(user.uid);
        setMemberLoading(false);
      });

    return () => {
      active = false;
      unsubOwn?.();
    };
  }, [user, readDriveMemory, writeDriveMemory]);

  const owner = isOwnerEmail(user?.email);
  const hasActiveAccess = Boolean(user && (owner || memberRecord?.enabled));

  useEffect(() => {
    if (!user || !hasActiveAccess) {
      setFiles([]);
      setCustomCards([]);
      setFilesLoading(false);
      setFilesResolvedUid(null);
      setConfigLoaded(false);
      return;
    }

    setFilesLoading(true);
    const unsubFiles = subscribeVaultFiles(user.uid, (list) => {
      setFiles(list);
      setFilesLoading(false);
      setFilesResolvedUid(user.uid);
    });

    const unsubCards = subscribeVaultCards(user.uid, (cards) => {
      setCustomCards(cards);
    });

    getVaultConfig(user.uid)
      .then(async (cfg) => {
        setVaultConfig(cfg);
        const accountKey = await deriveAccountVaultKey(user.uid, user.email || '');
        const storageKey = `brankas_vault_key_${user.uid}`;
        const pendingPass = pendingPassphraseRef.current;
        pendingPassphraseRef.current = null;

        const activateAccountKey = async (driveFolderId = '') => {
          const canary = await createPassphraseCanary(accountKey);
          await saveVaultConfig(
            user.uid,
            canary.canaryCiphertext,
            canary.canarySalt,
            canary.canaryIv,
            driveFolderId
          );
          const updatedCfg = await getVaultConfig(user.uid);
          setVaultConfig(updatedCfg);
          setPassphrase(accountKey);
          try {
            localStorage.removeItem(storageKey);
          } catch {
            // ignore storage errors
          }
        };

        if (pendingPass && pendingPass.length >= 8) {
          if (!cfg) {
            const canary = await createPassphraseCanary(pendingPass);
            await saveVaultConfig(
              user.uid,
              canary.canaryCiphertext,
              canary.canarySalt,
              canary.canaryIv,
              ''
            );
            const updatedCfg = await getVaultConfig(user.uid);
            setVaultConfig(updatedCfg);
            setPassphrase(pendingPass);
            try {
              const wrapped = await wrapSessionPassphrase(pendingPass, accountKey);
              localStorage.setItem(storageKey, wrapped);
            } catch {
              // ignore storage errors
            }
            setConfigLoaded(true);
            return;
          }

          const validPending = await verifyPassphraseCanary(
            pendingPass,
            cfg.canaryCiphertext,
            cfg.canarySalt,
            cfg.canaryIv
          );
          if (validPending) {
            setPassphrase(pendingPass);
            setExternalError(null);
            try {
              const wrapped = await wrapSessionPassphrase(pendingPass, accountKey);
              localStorage.setItem(storageKey, wrapped);
            } catch {
              // ignore storage errors
            }
            setConfigLoaded(true);
            return;
          }
        }

        if (!cfg) {
          await activateAccountKey('');
          setConfigLoaded(true);
          return;
        }

        const matchesAccountKey = await verifyPassphraseCanary(
          accountKey,
          cfg.canaryCiphertext,
          cfg.canarySalt,
          cfg.canaryIv
        );
        if (matchesAccountKey) {
          setPassphrase(accountKey);
          setExternalError(null);
          setConfigLoaded(true);
          return;
        }

        try {
          const wrapped = localStorage.getItem(storageKey);
          if (wrapped) {
            const unwrapped = await unwrapSessionPassphrase(wrapped, accountKey);
            if (
              unwrapped &&
              (await verifyPassphraseCanary(
                unwrapped,
                cfg.canaryCiphertext,
                cfg.canarySalt,
                cfg.canaryIv
              ))
            ) {
              setPassphrase(unwrapped);
              setExternalError(null);
              setConfigLoaded(true);
              return;
            }
          }
        } catch {
          // ignore storage errors
        }

        const hasExistingFiles = await hasAnyVaultFiles(user.uid);
        if (!hasExistingFiles) {
          await activateAccountKey(cfg.driveFolderId || '');
          setExternalError(null);
        } else if (pendingPass) {
          setExternalError(
            'Kata sandi brankas yang dimasukkan saat login tidak cocok dengan brankas sebelumnya. Klik Buka Kunci Brankas untuk mencoba lagi.'
          );
        }

        setConfigLoaded(true);
      })
      .catch(() => {
        setConfigLoaded(true);
      });

    let unsubMembers: (() => void) | undefined;
    let unsubInvites: (() => void) | undefined;

    if (owner) {
      unsubMembers = subscribeAllMembers((list) => setAllMembers(list));
      unsubInvites = subscribeMemberInvites((list) => setInvites(list));
    }

    return () => {
      unsubFiles();
      unsubCards();
      unsubMembers?.();
      unsubInvites?.();
    };
  }, [user, hasActiveAccess, owner]);

  useEffect(() => {
    if (!accessToken || !user) return;
    const email = user.email || '';
    writeDriveMemory(user.uid, email, vaultConfig?.driveFolderId || '');

    if (memberRecord && !memberRecord.driveConnected) {
      void markMemberDriveConnected(user.uid, email).catch(() => {
        // non-blocking
      });
    }

    if (!hasActiveAccess) return;

    void flushPendingDriveDeletes(user.uid, accessToken);

    fetchDriveQuota(accessToken)
      .then((q) => {
        if (q) setDriveQuota(q);
      })
      .catch(() => {
        // Optional quota display
      });

    if (
      configLoaded &&
      vaultConfig &&
      !vaultConfig.driveFolderId &&
      resolvingFolderUidRef.current !== user.uid
    ) {
      resolvingFolderUidRef.current = user.uid;
      ensureVaultFolder(accessToken)
        .then((folderId) => {
          if (!folderId) return;
          writeDriveMemory(user.uid, email, folderId);
          return saveVaultConfig(
            user.uid,
            vaultConfig.canaryCiphertext,
            vaultConfig.canarySalt,
            vaultConfig.canaryIv,
            folderId
          ).then(() => {
            setVaultConfig((prev) => (prev ? { ...prev, driveFolderId: folderId } : prev));
          });
        })
        .catch(() => {
          // Will retry on upload if needed
        })
        .finally(() => {
          if (resolvingFolderUidRef.current === user.uid) {
            resolvingFolderUidRef.current = null;
          }
        });
    }
  }, [
    accessToken,
    hasActiveAccess,
    user,
    memberRecord,
    configLoaded,
    vaultConfig,
    writeDriveMemory,
  ]);

  const handleSignIn = useCallback(
    async (initialPassphrase?: string, emailHint?: string): Promise<GoogleSignInResult> => {
      if (isSigningInRef.current) {
        return {
          ok: false,
          errorCode: 'auth/in-progress',
          errorMessage: 'Proses login Google sedang berjalan. Tunggu sebentar...',
        };
      }
      isSigningInRef.current = true;
      setIsSigningIn(true);
      setAuthError(null);
      pendingPassphraseRef.current = initialPassphrase || null;
      try {
        const result = await googleSignIn(emailHint);
        justSignedInUidRef.current = result.user.uid;
        if (result.accessToken) {
          writeDriveMemory(result.user.uid, result.user.email || '', '');
        }
        setUser(result.user);
        setAccessToken(result.accessToken);
        return { ok: true };
      } catch (err: unknown) {
        pendingPassphraseRef.current = null;
        const info = getGoogleSignInErrorInfo(err);
        setAuthError(info.message);
        return {
          ok: false,
          errorCode: info.code,
          errorMessage: info.message,
          hostname: info.hostname,
        };
      } finally {
        isSigningInRef.current = false;
        setIsSigningIn(false);
      }
    },
    [writeDriveMemory]
  );

  const handleVerifyGoogleForReset = useCallback(async (targetEmail: string): Promise<boolean> => {
    if (isSigningInRef.current) {
      return false;
    }
    isSigningInRef.current = true;
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn(targetEmail);
      const signedEmail = (result.user.email || '').trim().toLowerCase();
      if (signedEmail !== targetEmail.trim().toLowerCase()) {
        throw new Error(
          `Akun Google yang dipilih (${signedEmail}) tidak sama dengan ${targetEmail}. Pilih akun yang sesuai.`
        );
      }
      justSignedInUidRef.current = result.user.uid;
      if (result.accessToken) {
        writeDriveMemory(result.user.uid, result.user.email || '', '');
      }
      setUser(result.user);
      setAccessToken(result.accessToken);
      setResetDeepLinkOpen(true);
      return true;
    } catch (err: unknown) {
      const info = getGoogleSignInErrorInfo(err);
      throw new Error(info.message);
    } finally {
      isSigningInRef.current = false;
      setIsSigningIn(false);
    }
  }, [writeDriveMemory]);

  const handleRefreshDriveAuth = useCallback(async (): Promise<string | null> => {
    setExternalError(null);
    try {
      const token = await refreshDriveToken(user?.email || undefined);
      setAccessToken(token);
      if (user) {
        writeDriveMemory(user.uid, user.email || '', vaultConfig?.driveFolderId || '');
        void markMemberDriveConnected(user.uid, user.email || '').catch(() => {
          // non-blocking
        });
      }
      return token;
    } catch (err: unknown) {
      setExternalError(
        err instanceof Error ? err.message : 'Gagal menghubungkan izin akses Google Drive.'
      );
      return null;
    }
  }, [user, vaultConfig?.driveFolderId, writeDriveMemory]);

  const handleSetPassphrase = useCallback(
    async (
      pass: string,
      newCanary?: { canaryCiphertext: string; canarySalt: string; canaryIv: string }
    ) => {
      if (!user) return;
      if (newCanary) {
        await saveVaultConfig(
          user.uid,
          newCanary.canaryCiphertext,
          newCanary.canarySalt,
          newCanary.canaryIv,
          vaultConfig?.driveFolderId || ''
        );
        const updated = await getVaultConfig(user.uid);
        setVaultConfig(updated);
      }
      setPassphrase(pass);
      try {
        const accountKey = await deriveAccountVaultKey(user.uid, user.email || '');
        const storageKey = `brankas_vault_key_${user.uid}`;
        if (pass === accountKey) {
          localStorage.removeItem(storageKey);
        } else {
          const wrapped = await wrapSessionPassphrase(pass, accountKey);
          localStorage.setItem(storageKey, wrapped);
        }
      } catch {
        // ignore storage errors
      }
    },
    [user, vaultConfig?.driveFolderId]
  );

  const handleFolderResolved = useCallback(
    (folderId: string) => {
      if (!user || !vaultConfig) return;
      writeDriveMemory(user.uid, user.email || '', folderId);
      if (vaultConfig.driveFolderId === folderId) return;
      void saveVaultConfig(
        user.uid,
        vaultConfig.canaryCiphertext,
        vaultConfig.canarySalt,
        vaultConfig.canaryIv,
        folderId
      ).then(() => {
        setVaultConfig((prev) => (prev ? { ...prev, driveFolderId: folderId } : prev));
      });
    },
    [user, vaultConfig, writeDriveMemory]
  );

  const handleLogout = useCallback(async () => {
    if (user?.uid) {
      try {
        localStorage.removeItem(`brankas_vault_key_${user.uid}`);
      } catch {
        // ignore
      }
    }
    try {
      localStorage.removeItem('brankas_nav_state_v1');
      if (typeof window !== 'undefined' && window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch {
      // ignore
    }
    setPassphrase(null);
    pendingPassphraseRef.current = null;
    setAccessToken(null);
    await logout();
  }, [user?.uid]);

  const isBooting =
    !authReady || Boolean(user && (memberLoading || memberResolvedUid !== user.uid));
  const bootPhaseLabel = !authReady
    ? 'Memeriksa sesi akun...'
    : 'Menyiapkan ruang brankas...';

  const effectiveFilesLoading = hasActiveAccess
    ? filesLoading || filesResolvedUid !== user?.uid
    : false;

  const driveRemembered = hasActiveAccess
    ? Boolean(
        accessToken ||
          memberRecord?.driveConnected ||
          vaultConfig?.driveFolderId ||
          driveMemoryConnected
      )
    : false;
  const rememberedDriveEmail = hasActiveAccess
    ? memberRecord?.driveEmail || driveMemoryEmail || user?.email || ''
    : '';

  return (
    <>
      {!isBooting && !user && (
        <VaultDashboard
          isGuest={true}
          isAccessActive={false}
          userEmail=""
          userName="Tamu"
          userUid="guest"
          isOwner={false}
          appSettings={appSettings}
          files={[]}
          filesLoading={false}
          customCards={[]}
          members={[]}
          invites={[]}
          vaultConfig={null}
          configLoaded={true}
          passphrase={null}
          accessToken={null}
          driveQuota={null}
          externalError={null}
          themeMode={themeMode}
          onChangeTheme={setThemeMode}
          onSetPassphrase={async () => {}}
          onLockVault={() => {}}
          onRefreshDriveAuth={async () => null}
          onFolderResolved={() => {}}
          onLogout={() => {}}
          onRequestGoogleSignIn={(emailHint, initialPass) =>
            handleSignIn(initialPass, emailHint)
          }
          onVerifyGoogleForReset={handleVerifyGoogleForReset}
          isSigningIn={isSigningIn}
          initialForgotOpen={resetDeepLinkOpen}
          onClearInitialForgot={() => {
            setResetDeepLinkOpen(false);
            if (typeof window !== 'undefined' && window.location.search.includes('resetVault')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
          initialQrisOpen={false}
          onDismissStartupQris={() => setStartupQrisDismissed(true)}
        />
      )}

      {!isBooting && user && (
        <VaultDashboard
          isGuest={false}
          isAccessActive={hasActiveAccess}
          userEmail={user.email || ''}
          userName={user.displayName || user.email || 'Pengguna'}
          userUid={user.uid}
          isOwner={owner}
          appSettings={appSettings}
          files={hasActiveAccess ? files : []}
          filesLoading={effectiveFilesLoading}
          customCards={hasActiveAccess ? customCards : []}
          members={owner ? allMembers : []}
          invites={owner ? invites : []}
          vaultConfig={hasActiveAccess ? vaultConfig : null}
          configLoaded={hasActiveAccess ? configLoaded : false}
          passphrase={hasActiveAccess ? passphrase : null}
          accessToken={hasActiveAccess ? accessToken : null}
          driveRemembered={driveRemembered}
          rememberedDriveEmail={rememberedDriveEmail}
          driveQuota={hasActiveAccess ? driveQuota : null}
          externalError={hasActiveAccess ? externalError : null}
          onClearExternalError={() => setExternalError(null)}
          themeMode={themeMode}
          onChangeTheme={setThemeMode}
          onSetPassphrase={handleSetPassphrase}
          onLockVault={() => setPassphrase(null)}
          onRefreshDriveAuth={handleRefreshDriveAuth}
          onFolderResolved={handleFolderResolved}
          onLogout={() => void handleLogout()}
          initialForgotOpen={resetDeepLinkOpen}
          onClearInitialForgot={() => {
            setResetDeepLinkOpen(false);
            if (typeof window !== 'undefined' && window.location.search.includes('resetVault')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
          initialQrisOpen={false}
          onDismissStartupQris={() => setStartupQrisDismissed(true)}
        />
      )}

      <VaultBootScreen visible={isBooting} phaseLabel={bootPhaseLabel} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrankasApp />
    </ErrorBoundary>
  );
}
