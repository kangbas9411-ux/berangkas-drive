/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  getCachedAccessToken,
  googleSignIn,
  initAuth,
  logout,
  refreshDriveToken,
} from './lib/firebase';
import { createPassphraseCanary, verifyPassphraseCanary } from './lib/cryptoVault';
import { fetchDriveQuota } from './lib/driveClient';
import {
  getVaultConfig,
  isOwnerEmail,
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
import { PendingAccessView } from './components/PendingAccessView';
import { VaultDashboard } from './components/VaultDashboard';

function BrankasApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [memberRecord, setMemberRecord] = useState<MemberRecord | null>(null);
  const [memberLoading, setMemberLoading] = useState(false);

  const [files, setFiles] = useState<VaultFileRecord[]>([]);
  const [filesLoading, setFilesLoading] = useState(true);
  const [customCards, setCustomCards] = useState<VaultCardRecord[]>([]);

  const [allMembers, setAllMembers] = useState<MemberRecord[]>([]);
  const [invites, setInvites] = useState<MemberInviteRecord[]>([]);

  const [vaultConfig, setVaultConfig] = useState<VaultConfigRecord | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [passphrase, setPassphrase] = useState<string | null>(null);
  const pendingPassphraseRef = useRef<string | null>(null);
  const isSigningInRef = useRef(false);
  const [driveQuota, setDriveQuota] = useState<DriveStorageQuota | null>(null);
  const [externalError, setExternalError] = useState<string | null>(null);
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>('dark');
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

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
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
        setAuthReady(true);
      },
      () => {
        if (isSigningInRef.current) return;
        setUser(null);
        setAccessToken(null);
        setMemberRecord(null);
        setFiles([]);
        setCustomCards([]);
        setAllMembers([]);
        setInvites([]);
        setVaultConfig(null);
        setConfigLoaded(false);
        setPassphrase(null);
        pendingPassphraseRef.current = null;
        setDriveQuota(null);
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

    setMemberLoading(true);
    syncMemberOnLogin(user)
      .then((initialRecord) => {
        if (!active) return;
        setMemberRecord(initialRecord);
        setMemberLoading(false);

        unsubOwn = subscribeOwnMember(user.uid, (liveMember) => {
          if (!active) return;
          if (liveMember) {
            setMemberRecord(liveMember);
            if (!liveMember.enabled && !isOwnerEmail(user.email)) {
              setPassphrase(null);
            }
          }
        });
      })
      .catch((err) => {
        if (!active) return;
        setAuthError(err instanceof Error ? err.message : 'Gagal memuat profil anggota.');
        setMemberLoading(false);
      });

    return () => {
      active = false;
      unsubOwn?.();
    };
  }, [user]);

  const owner = isOwnerEmail(user?.email);
  const hasActiveAccess = Boolean(user && (owner || memberRecord?.enabled));

  useEffect(() => {
    if (!user || !hasActiveAccess) {
      setFiles([]);
      setCustomCards([]);
      setFilesLoading(false);
      setConfigLoaded(false);
      return;
    }

    setFilesLoading(true);
    const unsubFiles = subscribeVaultFiles(user.uid, (list) => {
      setFiles(list);
      setFilesLoading(false);
    });

    const unsubCards = subscribeVaultCards(user.uid, (cards) => {
      setCustomCards(cards);
    });

    getVaultConfig(user.uid)
      .then(async (cfg) => {
        setVaultConfig(cfg);
        const pendingPass = pendingPassphraseRef.current;
        if (pendingPass && pendingPass.length >= 8) {
          pendingPassphraseRef.current = null;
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
          } else {
            const valid = await verifyPassphraseCanary(
              pendingPass,
              cfg.canaryCiphertext,
              cfg.canarySalt,
              cfg.canaryIv
            );
            if (valid) {
              setPassphrase(pendingPass);
              setExternalError(null);
            } else {
              setExternalError(
                'Kata sandi brankas yang dimasukkan saat login tidak cocok. Klik Buka Kunci Brankas untuk mencoba lagi.'
              );
            }
          }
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
    if (!accessToken || !hasActiveAccess) return;
    fetchDriveQuota(accessToken)
      .then((q) => {
        if (q) setDriveQuota(q);
      })
      .catch(() => {
        // Optional quota display
      });
  }, [accessToken, hasActiveAccess]);

  const handleSignIn = useCallback(
    async (initialPassphrase?: string, emailHint?: string): Promise<boolean> => {
      if (isSigningInRef.current) {
        return false;
      }
      isSigningInRef.current = true;
      setIsSigningIn(true);
      setAuthError(null);
      pendingPassphraseRef.current = initialPassphrase || null;
      try {
        const result = await googleSignIn(emailHint);
        setUser(result.user);
        setAccessToken(result.accessToken);
        return true;
    } catch (err: unknown) {
      pendingPassphraseRef.current = null;
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setAuthError(
          'Popup login Google ditutup sebelum selesai. Pastikan popup tidak terblokir atau coba klik 1 kali lagi.'
        );
      } else if (code === 'auth/cancelled-popup-request') {
        setAuthError(
          'Permintaan login sebelumnya dibatalkan karena klik berulang. Klik 1 kali saja untuk masuk.'
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup diblokir browser. Izinkan popup untuk masuk dengan Google.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(null);
      } else {
        setAuthError(null);
      }
      return false;
    } finally {
      isSigningInRef.current = false;
      setIsSigningIn(false);
    }
  }, []);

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
      setUser(result.user);
      setAccessToken(result.accessToken);
      setResetDeepLinkOpen(true);
      return true;
    } finally {
      isSigningInRef.current = false;
      setIsSigningIn(false);
    }
  }, []);

  const handleRefreshDriveAuth = useCallback(async (): Promise<string | null> => {
    setExternalError(null);
    try {
      const token = await refreshDriveToken(user?.email || undefined);
      setAccessToken(token);
      return token;
    } catch (err: unknown) {
      setExternalError(
        err instanceof Error ? err.message : 'Gagal menghubungkan izin akses Google Drive.'
      );
      return null;
    }
  }, [user?.email]);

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
    },
    [user, vaultConfig?.driveFolderId]
  );

  const handleFolderResolved = useCallback(
    (folderId: string) => {
      if (!user || !vaultConfig) return;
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
    [user, vaultConfig]
  );

  const handleLogout = useCallback(async () => {
    setPassphrase(null);
    pendingPassphraseRef.current = null;
    setAccessToken(null);
    await logout();
  }, []);

  if (!authReady || (user && memberLoading)) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#090D16] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600 dark:text-slate-400">Memuat BrankasDrive...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <VaultDashboard
        isGuest={true}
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
    );
  }

  if (!hasActiveAccess) {
    return (
      <PendingAccessView
        userEmail={user.email || ''}
        displayName={user.displayName || 'Anggota'}
        onLogout={() => void handleLogout()}
      />
    );
  }

  return (
    <VaultDashboard
      userEmail={user.email || ''}
      userName={user.displayName || user.email || 'Pengguna'}
      userUid={user.uid}
      isOwner={owner}
      appSettings={appSettings}
      files={files}
      filesLoading={filesLoading}
      customCards={customCards}
      members={allMembers}
      invites={invites}
      vaultConfig={vaultConfig}
      configLoaded={configLoaded}
      passphrase={passphrase}
      accessToken={accessToken}
      driveQuota={driveQuota}
      externalError={externalError}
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
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrankasApp />
    </ErrorBoundary>
  );
}
