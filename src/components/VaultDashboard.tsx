import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Coffee,
  Download,
  Eye,
  EyeOff,
  FolderLock,
  HardDrive,
  Info,
  KeyRound,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePersistentUploadManager } from '../hooks/usePersistentUploadManager';
import {
  base64ToBytes,
  computeSha256Hex,
  createPassphraseCanary,
  decompressLossless,
  decryptVaultContainer,
  toBlobPart,
} from '../lib/cryptoVault';
import {
  deleteDriveFile,
  downloadEncryptedBlobFromDrive,
  DriveAuthExpiredError,
  enqueuePendingDriveDelete,
  ensureVaultFolder,
  uploadEncryptedBlobToDrive,
} from '../lib/driveClient';
import {
  ACTIVE_FIREBASE_PROJECT_ID,
  type GoogleSignInResult,
} from '../lib/firebase';
import {
  calcSavingsPercent,
  formatBytes,
  formatTimestampID,
} from '../lib/formatters';
import {
  cacheEncryptedContainer,
  getCachedEncryptedContainer,
  getOfflineUploadQueue,
  OFFLINE_QUEUE_EVENT,
  removeCachedEncryptedContainer,
  removeOfflineUpload,
} from '../lib/offlineVaultStore';
import {
  createVaultFileRecord,
  deleteVaultCardRecord,
  deleteVaultFileRecord,
  saveVaultConfig,
  saveVaultFileThumb,
} from '../lib/vaultFirestore';
import {
  AppSettingsRecord,
  BUILT_IN_CARDS,
  CardIconKey,
  DriveStorageQuota,
  FileCategory,
  inferCardIdFromFile,
  MemberInviteRecord,
  MemberRecord,
  VaultCardRecord,
  VaultConfigRecord,
  VaultFileRecord,
  VaultMenuCardDef,
} from '../types/vault';
import { AdminDisplaySettingsPanel } from './AdminDisplaySettingsPanel';
import { Card3DIcon, SOLID_CARD_THEMES } from './Card3DArt';
import { CardFolderWorkspace } from './CardFolderWorkspace';
import { ChatGPTSettingsPopup } from './ChatGPTSettingsPopup';
import { ConfirmActionModal } from './ConfirmActionModal';
import { CreateCardModal } from './CreateCardModal';
import {
  DecryptedContentModal,
  DecryptedViewerPayload,
} from './DecryptedContentModal';
import { FileDetailsDrawer } from './FileDetailsDrawer';
import { FileLongPressModal } from './FileLongPressModal';
import { ForgotPasswordModal } from './ForgotPasswordModal';
import {
  clearThumbnailUrlCache,
  generateEncryptedMediaThumbnail,
  isMediaPreviewable,
} from '../lib/mediaThumbnail';
import { GoogleSignInButton } from './GoogleSignInButton';
import { MediaPreviewModal } from './MediaPreviewModal';
import { OfflineIndicator } from './OfflineIndicator';
import { OwnerAccessPanel } from './OwnerAccessPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { QuickVaultEntryModal } from './QuickVaultEntryModal';
import { RegisterPricingModal } from './RegisterPricingModal';
import { UploadPipelineModal } from './UploadPipelineModal';
import { VaultFileThumbnail } from './VaultFileThumbnail';
import { VaultPassphraseModal } from './VaultPassphraseModal';

type ActiveSection = 'vault' | 'members' | 'admin_settings' | 'security';

const NAV_STORAGE_KEY = 'brankas_nav_state_v1';

interface PersistedNavState {
  uid: string;
  section: ActiveSection;
  selectedCardId: string | null;
  folderViewMode: 'grid' | 'list';
  layoutMode: 'grid' | 'list' | null;
  categoryFilter: 'semua' | FileCategory;
  searchQuery: string;
  mediaFileId: string | null;
  selectedFileId: string | null;
  textFileId: string | null;
}

const VALID_CATEGORIES = new Set<'semua' | FileCategory>([
  'semua',
  'dokumen',
  'gambar',
  'arsip',
  'media',
  'lainnya',
]);

function normalizeSection(
  raw: string | null | undefined,
  isOwner: boolean,
  isGuest: boolean
): ActiveSection {
  if (raw === 'members' || raw === 'admin_settings') {
    return isOwner && !isGuest ? raw : 'vault';
  }
  if (raw === 'security') return 'security';
  return 'vault';
}

function readInitialNavState(
  userUid: string,
  isOwner: boolean,
  isGuest: boolean,
  defaultCardLayout: 'grid' | 'list'
): {
  section: ActiveSection;
  selectedCardId: string | null;
  folderViewMode: 'grid' | 'list';
  layoutMode: 'grid' | 'list';
  hasExplicitLayout: boolean;
  categoryFilter: 'semua' | FileCategory;
  searchQuery: string;
  mediaFileId: string | null;
  selectedFileId: string | null;
  textFileId: string | null;
} {
  let stored: Partial<PersistedNavState> | null = null;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(NAV_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedNavState>;
        if (parsed && parsed.uid === userUid) {
          stored = parsed;
        }
      }
    } catch {
      stored = null;
    }

    // URL hash takes precedence when present (deep link / direct refresh)
    try {
      const hash = window.location.hash;
      if (hash && hash.length > 1) {
        const params = new URLSearchParams(hash.slice(1));
        const hashSection = params.get('s');
        const hashCard = params.get('c');
        if (hashSection || hashCard) {
          const resolvedSection = normalizeSection(hashSection || 'vault', isOwner, isGuest);
          return {
            section: resolvedSection,
            selectedCardId: resolvedSection === 'vault' && hashCard ? hashCard : null,
            folderViewMode: stored?.folderViewMode === 'list' ? 'list' : 'grid',
            layoutMode:
              stored?.layoutMode === 'grid' || stored?.layoutMode === 'list'
                ? stored.layoutMode
                : defaultCardLayout,
            hasExplicitLayout:
              stored?.layoutMode === 'grid' || stored?.layoutMode === 'list',
            categoryFilter:
              stored?.categoryFilter && VALID_CATEGORIES.has(stored.categoryFilter)
                ? stored.categoryFilter
                : 'semua',
            searchQuery: typeof stored?.searchQuery === 'string' ? stored.searchQuery : '',
            mediaFileId: typeof stored?.mediaFileId === 'string' ? stored.mediaFileId : null,
            selectedFileId:
              typeof stored?.selectedFileId === 'string' ? stored.selectedFileId : null,
            textFileId: typeof stored?.textFileId === 'string' ? stored.textFileId : null,
          };
        }
      }
    } catch {
      // Ignore malformed hash
    }
  }

  const resolvedSection = normalizeSection(stored?.section, isOwner, isGuest);
  return {
    section: resolvedSection,
    selectedCardId:
      resolvedSection === 'vault' && typeof stored?.selectedCardId === 'string'
        ? stored.selectedCardId
        : null,
    folderViewMode: stored?.folderViewMode === 'list' ? 'list' : 'grid',
    layoutMode:
      stored?.layoutMode === 'grid' || stored?.layoutMode === 'list'
        ? stored.layoutMode
        : defaultCardLayout,
    hasExplicitLayout:
      stored?.layoutMode === 'grid' || stored?.layoutMode === 'list',
    categoryFilter:
      stored?.categoryFilter && VALID_CATEGORIES.has(stored.categoryFilter)
        ? stored.categoryFilter
        : 'semua',
    searchQuery: typeof stored?.searchQuery === 'string' ? stored.searchQuery : '',
    mediaFileId: typeof stored?.mediaFileId === 'string' ? stored.mediaFileId : null,
    selectedFileId:
      typeof stored?.selectedFileId === 'string' ? stored.selectedFileId : null,
    textFileId: typeof stored?.textFileId === 'string' ? stored.textFileId : null,
  };
}

interface VaultDashboardProps {
  isGuest?: boolean;
  isAccessActive?: boolean;
  userEmail: string;
  userName: string;
  userUid: string;
  isOwner: boolean;
  appSettings: AppSettingsRecord;
  files: VaultFileRecord[];
  filesLoading: boolean;
  customCards: VaultCardRecord[];
  members: MemberRecord[];
  invites: MemberInviteRecord[];
  vaultConfig: VaultConfigRecord | null;
  configLoaded: boolean;
  passphrase: string | null;
  accessToken: string | null;
  driveRemembered?: boolean;
  rememberedDriveEmail?: string;
  driveQuota: DriveStorageQuota | null;
  externalError?: string | null;
  onClearExternalError?: () => void;
  themeMode: 'dark' | 'light';
  onChangeTheme: (mode: 'dark' | 'light') => void;
  onSetPassphrase: (
    passphrase: string,
    newCanary?: { canaryCiphertext: string; canarySalt: string; canaryIv: string }
  ) => Promise<void>;
  onLockVault: () => void;
  onRefreshDriveAuth: () => Promise<string | null>;
  onFolderResolved: (folderId: string) => void;
  onLogout: () => void;
  onRequestGoogleSignIn?: (
    emailHint?: string,
    initialPassphrase?: string
  ) => Promise<GoogleSignInResult>;
  onVerifyGoogleForReset?: (targetEmail: string) => Promise<boolean>;
  isSigningIn?: boolean;
  initialForgotOpen?: boolean;
  onClearInitialForgot?: () => void;
  initialQrisOpen?: boolean;
  onDismissStartupQris?: () => void;
}

export const VaultDashboard: React.FC<VaultDashboardProps> = ({
  isGuest = false,
  isAccessActive = true,
  userEmail,
  userName,
  userUid,
  isOwner,
  appSettings,
  files,
  filesLoading,
  customCards,
  members,
  invites,
  vaultConfig,
  configLoaded,
  passphrase,
  accessToken,
  driveRemembered = false,
  rememberedDriveEmail = '',
  driveQuota,
  externalError,
  onClearExternalError,
  themeMode,
  onChangeTheme,
  onSetPassphrase,
  onLockVault,
  onRefreshDriveAuth,
  onFolderResolved,
  onLogout,
  onRequestGoogleSignIn,
  onVerifyGoogleForReset,
  isSigningIn = false,
  initialForgotOpen = false,
  onClearInitialForgot,
  initialQrisOpen = false,
  onDismissStartupQris,
}) => {
  const isPendingActivation = !isGuest && !isAccessActive;
  const isFeatureLocked = isGuest || !isAccessActive;
  const initialNav = useMemo(
    () => readInitialNavState(userUid, isOwner, isGuest, appSettings.defaultCardLayout),
    // Initialize synchronously once per mount/uid
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userUid]
  );
  const [section, setSection] = useState<ActiveSection>(initialNav.section);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(initialNav.selectedCardId);
  const [layoutMode, setLayoutMode] = useState<'grid' | 'list'>(initialNav.layoutMode);
  const [folderViewMode, setFolderViewMode] = useState<'grid' | 'list'>(initialNav.folderViewMode);
  const pendingOverlayRestoreRef = useRef<{
    mediaFileId: string | null;
    selectedFileId: string | null;
    textFileId: string | null;
  }>({
    mediaFileId: initialNav.mediaFileId,
    selectedFileId: initialNav.selectedFileId,
    textFileId: initialNav.textFileId,
  });
  const hasExplicitLayoutRef = useRef<boolean>(initialNav.hasExplicitLayout);
  const prevDefaultLayoutRef = useRef(appSettings.defaultCardLayout);
  const hasInAppHistoryRef = useRef(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsPopupOpen, setSettingsPopupOpen] = useState(false);
  const [qrisModalOpen, setQrisModalOpen] = useState(isGuest ? false : initialQrisOpen);
  const [forgotModalOpen, setForgotModalOpen] = useState(initialForgotOpen);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginFeedback, setLoginFeedback] = useState<{
    message: string;
    code?: string;
    hostname?: string;
  } | null>(null);
  const [copiedLoginDomain, setCopiedLoginDomain] = useState(false);

  React.useEffect(() => {
    if (prevDefaultLayoutRef.current !== appSettings.defaultCardLayout) {
      prevDefaultLayoutRef.current = appSettings.defaultCardLayout;
      if (!hasExplicitLayoutRef.current) {
        setLayoutMode(appSettings.defaultCardLayout);
      }
    }
  }, [appSettings.defaultCardLayout]);

  React.useEffect(() => {
    if (initialForgotOpen) {
      setForgotModalOpen(true);
    }
  }, [initialForgotOpen]);

  React.useEffect(() => {
    if (initialQrisOpen) {
      setQrisModalOpen(true);
    }
  }, [initialQrisOpen]);

  const [categoryFilter, setCategoryFilter] = useState<'semua' | FileCategory>(
    initialNav.categoryFilter
  );
  const [searchQuery, setSearchQuery] = useState(initialNav.searchQuery);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [quickEntryOpen, setQuickEntryOpen] = useState(false);
  const [createCardOpen, setCreateCardOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<VaultCardRecord | null>(null);
  const [deleteCardTarget, setDeleteCardTarget] = useState<VaultCardRecord | null>(null);
  const [isDeletingCard, setIsDeletingCard] = useState(false);

  const [passModalOpen, setPassModalOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<VaultFileRecord | null>(null);
  const [mediaPreviewTarget, setMediaPreviewTarget] = useState<VaultFileRecord | null>(null);
  const [decryptedViewer, setDecryptedViewer] = useState<DecryptedViewerPayload | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VaultFileRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [longPressTarget, setLongPressTarget] = useState<VaultFileRecord | null>(null);
  const [longPressAction, setLongPressAction] = useState<'download' | 'copy' | 'share' | null>(null);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const isOnline = useOnlineStatus();
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);
  const syncingOfflineRef = useRef(false);

  // Synced browser/hardware Back button navigation (modals -> cards/sections -> Beranda)
  const sectionRef = useRef<ActiveSection>(section);
  sectionRef.current = section;
  const selectedCardIdRef = useRef<string | null>(selectedCardId);
  selectedCardIdRef.current = selectedCardId;

  const anyOverlayOpen = Boolean(
    mediaPreviewTarget ||
      decryptedViewer ||
      deleteTarget ||
      deleteCardTarget ||
      longPressTarget ||
      selectedFile ||
      uploadOpen ||
      quickEntryOpen ||
      createCardOpen ||
      forgotModalOpen ||
      passModalOpen ||
      qrisModalOpen ||
      loginModalOpen ||
      settingsPopupOpen ||
      globalSearchOpen ||
      mobileMenuOpen
  );

  const modalStateRef = useRef({
    mediaPreviewTarget: Boolean(mediaPreviewTarget),
    decryptedViewer: Boolean(decryptedViewer),
    deleteTarget: Boolean(deleteTarget),
    deleteCardTarget: Boolean(deleteCardTarget),
    longPressTarget: Boolean(longPressTarget),
    selectedFile: Boolean(selectedFile),
    uploadOpen,
    quickEntryOpen,
    createCardOpen,
    forgotModalOpen,
    passModalOpen,
    qrisModalOpen,
    loginModalOpen,
    settingsPopupOpen,
    globalSearchOpen,
    mobileMenuOpen,
  });
  modalStateRef.current = {
    mediaPreviewTarget: Boolean(mediaPreviewTarget),
    decryptedViewer: Boolean(decryptedViewer),
    deleteTarget: Boolean(deleteTarget),
    deleteCardTarget: Boolean(deleteCardTarget),
    longPressTarget: Boolean(longPressTarget),
    selectedFile: Boolean(selectedFile),
    uploadOpen,
    quickEntryOpen,
    createCardOpen,
    forgotModalOpen,
    passModalOpen,
    qrisModalOpen,
    loginModalOpen,
    settingsPopupOpen,
    globalSearchOpen,
    mobileMenuOpen,
  };

  const modalHistoryPushedRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (anyOverlayOpen && !modalHistoryPushedRef.current) {
      modalHistoryPushedRef.current = true;
      window.history.pushState({ brankasNav: true, layer: 'modal' }, '');
    } else if (!anyOverlayOpen && modalHistoryPushedRef.current) {
      modalHistoryPushedRef.current = false;
      if (window.history.state?.brankasNav === true && window.history.state?.layer === 'modal') {
        window.history.back();
      }
    }
  }, [anyOverlayOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = (event: PopStateEvent) => {
      const m = modalStateRef.current;
      const hadOpenModal =
        m.mediaPreviewTarget ||
        m.decryptedViewer ||
        m.deleteTarget ||
        m.deleteCardTarget ||
        m.longPressTarget ||
        m.selectedFile ||
        m.uploadOpen ||
        m.quickEntryOpen ||
        m.createCardOpen ||
        m.forgotModalOpen ||
        m.passModalOpen ||
        m.qrisModalOpen ||
        m.loginModalOpen ||
        m.settingsPopupOpen ||
        m.globalSearchOpen ||
        m.mobileMenuOpen;

      if (hadOpenModal) {
        modalHistoryPushedRef.current = false;
        if (m.mediaPreviewTarget) {
          setMediaPreviewTarget(null);
          return;
        }
        if (m.decryptedViewer) {
          setDecryptedViewer(null);
          return;
        }
        if (m.deleteTarget) {
          setDeleteTarget(null);
          return;
        }
        if (m.deleteCardTarget) {
          setDeleteCardTarget(null);
          return;
        }
        if (m.longPressTarget) {
          setLongPressTarget(null);
          return;
        }
        if (m.selectedFile) {
          setSelectedFile(null);
          return;
        }
        if (m.uploadOpen) {
          setUploadOpen(false);
          return;
        }
        if (m.quickEntryOpen) {
          setQuickEntryOpen(false);
          return;
        }
        if (m.createCardOpen) {
          setCreateCardOpen(false);
          setEditingCard(null);
          return;
        }
        if (m.forgotModalOpen) {
          setForgotModalOpen(false);
          onClearInitialForgot?.();
          return;
        }
        if (m.passModalOpen) {
          setPassModalOpen(false);
          return;
        }
        if (m.qrisModalOpen) {
          setQrisModalOpen(false);
          onDismissStartupQris?.();
          return;
        }
        if (m.loginModalOpen) {
          setLoginModalOpen(false);
          return;
        }
        if (m.settingsPopupOpen) {
          setSettingsPopupOpen(false);
          return;
        }
        if (m.globalSearchOpen) {
          setGlobalSearchOpen(false);
          return;
        }
        if (m.mobileMenuOpen) {
          setMobileMenuOpen(false);
          return;
        }
      }

      const st = event.state as { brankasNav?: boolean; layer?: string; detail?: string } | null;
      if (st?.brankasNav) {
        if (st.layer === 'card' && st.detail) {
          setSection('vault');
          setSelectedCardId(st.detail);
          return;
        }
        if (st.layer === 'section' && st.detail) {
          setSelectedCardId(null);
          setSection(st.detail as ActiveSection);
          return;
        }
      }

      if (selectedCardIdRef.current !== null) {
        setSelectedCardId(null);
        setSection('vault');
      } else if (sectionRef.current !== 'vault') {
        setSection('vault');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [onClearInitialForgot, onDismissStartupQris]);

  const openCard = useCallback((cardId: string) => {
    setCategoryFilter('semua');
    setSearchQuery('');
    setSection('vault');
    if (selectedCardIdRef.current !== cardId) {
      setSelectedCardId(cardId);
      if (typeof window !== 'undefined') {
        hasInAppHistoryRef.current = true;
        window.history.pushState({ brankasNav: true, layer: 'card', detail: cardId }, '');
      }
    }
  }, []);

  const openSection = useCallback((nextSection: ActiveSection) => {
    setSelectedCardId(null);
    if (nextSection === 'vault') {
      setSection('vault');
      return;
    }
    if (sectionRef.current !== nextSection) {
      setSection(nextSection);
      if (typeof window !== 'undefined') {
        hasInAppHistoryRef.current = true;
        window.history.pushState(
          { brankasNav: true, layer: 'section', detail: nextSection },
          ''
        );
      }
    }
  }, []);

  const goHome = useCallback(() => {
    setSection('vault');
    setSelectedCardId(null);
  }, []);

  const goBackFromCard = useCallback(() => {
    if (
      hasInAppHistoryRef.current &&
      typeof window !== 'undefined' &&
      window.history.state?.brankasNav === true &&
      window.history.state?.layer === 'card'
    ) {
      window.history.back();
      return;
    }
    setSelectedCardId(null);
  }, []);

  // Sync current page, card, view preferences, and open preview IDs for browser refresh
  useEffect(() => {
    if (typeof window === 'undefined' || !userUid) return;

    const pending = pendingOverlayRestoreRef.current;
    const stateToSave: PersistedNavState = {
      uid: userUid,
      section,
      selectedCardId,
      folderViewMode,
      layoutMode,
      categoryFilter,
      searchQuery,
      mediaFileId: mediaPreviewTarget?.fileId ?? pending.mediaFileId ?? null,
      selectedFileId: selectedFile?.fileId ?? pending.selectedFileId ?? null,
      textFileId: decryptedViewer?.file.fileId ?? pending.textFileId ?? null,
    };

    try {
      window.localStorage.setItem(NAV_STORAGE_KEY, JSON.stringify(stateToSave));
    } catch {
      // Ignore storage quota errors
    }

    let nextHash = '';
    if (section === 'vault' && selectedCardId) {
      nextHash = `#s=vault&c=${encodeURIComponent(selectedCardId)}`;
    } else if (section !== 'vault') {
      nextHash = `#s=${encodeURIComponent(section)}`;
    }

    if (window.location.hash !== nextHash) {
      const baseUrl = window.location.pathname + window.location.search;
      window.history.replaceState(window.history.state, '', baseUrl + nextHash);
    }
  }, [
    userUid,
    section,
    selectedCardId,
    folderViewMode,
    layoutMode,
    categoryFilter,
    searchQuery,
    mediaPreviewTarget?.fileId,
    selectedFile?.fileId,
    decryptedViewer?.file.fileId,
  ]);

  const refreshOfflineQueueCount = useCallback(async () => {
    if (isGuest || !userUid || userUid === 'guest') {
      setOfflineQueueCount(0);
      return;
    }
    const q = await getOfflineUploadQueue(userUid);
    setOfflineQueueCount(q.length);
  }, [isGuest, userUid]);

  useEffect(() => {
    void refreshOfflineQueueCount();
    const handler = () => {
      void refreshOfflineQueueCount();
    };
    window.addEventListener(OFFLINE_QUEUE_EVENT, handler);
    return () => window.removeEventListener(OFFLINE_QUEUE_EVENT, handler);
  }, [refreshOfflineQueueCount]);

  const syncOfflineQueue = useCallback(
    async (manualTrigger = false) => {
      if (!isOnline || syncingOfflineRef.current) return;
      const queue = await getOfflineUploadQueue(userUid);
      setOfflineQueueCount(queue.length);
      if (queue.length === 0) return;

      let token = accessToken;
      if (!token) {
        if (!manualTrigger) return;
        token = await onRefreshDriveAuth();
        if (!token) {
          setStatusNotice({
            type: 'error',
            message: 'Hubungkan izin Google Drive untuk menyinkronkan antrean file offline.',
          });
          return;
        }
      }

      syncingOfflineRef.current = true;
      setIsSyncingOffline(true);
      let syncedCount = 0;

      try {
        let folderId = vaultConfig?.driveFolderId || '';
        if (!folderId) {
          folderId = await ensureVaultFolder(token);
          onFolderResolved(folderId);
        }

        for (const item of queue) {
          if (!navigator.onLine) break;
          let driveResult;
          try {
            driveResult = await uploadEncryptedBlobToDrive(
              token,
              folderId,
              item.driveFileName,
              item.encryptedBytes
            );
          } catch (err) {
            if (err instanceof DriveAuthExpiredError) {
              const refreshed = await onRefreshDriveAuth();
              if (!refreshed) throw err;
              token = refreshed;
              folderId = vaultConfig?.driveFolderId || (await ensureVaultFolder(token));
              driveResult = await uploadEncryptedBlobToDrive(
                token,
                folderId,
                item.driveFileName,
                item.encryptedBytes
              );
            } else {
              throw err;
            }
          }

          await createVaultFileRecord({
            fileId: item.fileId,
            ownerUid: item.ownerUid,
            ownerEmail: item.ownerEmail,
            cardId: item.cardId,
            entryKind: item.entryKind,
            driveFileId: driveResult.id,
            driveFolderId: folderId,
            driveFileName: item.driveFileName,
            originalName: item.originalName,
            mimeType: item.mimeType,
            category: item.category,
            originalSize: item.originalSize,
            compressedSize: item.compressedSize,
            encryptedSize: item.encryptedSize,
            compressionAlgo: item.compressionAlgo,
            encryptionAlgo: item.encryptionAlgo,
            sha256: item.sha256,
            encryptedThumb: item.encryptedThumb,
          });

          await removeOfflineUpload(item.fileId);
          syncedCount += 1;
        }

        if (syncedCount > 0) {
          setStatusNotice({
            type: 'success',
            message: `Berhasil menyinkronkan ${syncedCount} file offline ke Google Drive.`,
          });
        }
      } catch (err) {
        setStatusNotice({
          type: 'error',
          message:
            err instanceof Error
              ? `Sinkronisasi offline terhenti: ${err.message}`
              : 'Sinkronisasi antrean offline ke Google Drive gagal.',
        });
      } finally {
        syncingOfflineRef.current = false;
        setIsSyncingOffline(false);
        await refreshOfflineQueueCount();
      }
    },
    [
      accessToken,
      isOnline,
      onFolderResolved,
      onRefreshDriveAuth,
      refreshOfflineQueueCount,
      userUid,
      vaultConfig?.driveFolderId,
    ]
  );

  useEffect(() => {
    if (isOnline && accessToken && offlineQueueCount > 0) {
      void syncOfflineQueue(false);
    }
  }, [accessToken, isOnline, offlineQueueCount, syncOfflineQueue]);

  const uploadManager = usePersistentUploadManager({
    ownerUid: isFeatureLocked ? '' : userUid,
    ownerEmail: userEmail,
    passphrase,
    accessToken,
    cachedFolderId: vaultConfig?.driveFolderId || '',
    onFolderResolved,
    onRequestUnlock: () => {
      setUploadOpen(false);
      setPassModalOpen(true);
    },
    onRequestDriveAuth: onRefreshDriveAuth,
    onClearDriveError: onClearExternalError,
  });

  // Change passphrase state
  const [newPass, setNewPass] = useState('');
  const [confirmNewPass, setConfirmNewPass] = useState('');
  const [passChangeMsg, setPassChangeMsg] = useState<string | null>(null);
  const [isChangingPass, setIsChangingPass] = useState(false);

  const allMenuCards = useMemo<VaultMenuCardDef[]>(() => {
    const mappedCustom: VaultMenuCardDef[] = customCards.map((c) => ({
      cardId: c.cardId,
      name: c.name,
      description: c.description || 'Kartu brankas kustom Anda.',
      icon: c.icon as CardIconKey,
      color: c.color,
      isBuiltIn: false,
      defaultKind: 'note',
    }));
    return [...BUILT_IN_CARDS, ...mappedCustom];
  }, [customCards]);

  const activeCard = useMemo(
    () => allMenuCards.find((c) => c.cardId === selectedCardId) ?? null,
    [allMenuCards, selectedCardId]
  );

  const isRestoringCard = section === 'vault' && Boolean(selectedCardId) && !activeCard && filesLoading;
  const isInsideCard = section === 'vault' && (Boolean(activeCard) || isRestoringCard);

  useEffect(() => {
    if (!filesLoading && section === 'vault' && selectedCardId && !activeCard) {
      setSelectedCardId(null);
    }
  }, [filesLoading, section, selectedCardId, activeCard]);

  // Auto-dismiss bottom status & error notifications after 5 seconds
  useEffect(() => {
    if (!statusNotice) return;
    const timer = window.setTimeout(() => {
      setStatusNotice(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [statusNotice]);

  useEffect(() => {
    if (!externalError || !onClearExternalError) return;
    const timer = window.setTimeout(() => {
      onClearExternalError();
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [externalError, onClearExternalError]);

  // Compute item counts and sizes per card
  const cardMetrics = useMemo(() => {
    const map = new Map<string, { count: number; storedBytes: number; originalBytes: number }>();
    for (const f of files) {
      const cid = f.cardId || inferCardIdFromFile(f.originalName, f.mimeType);
      const prev = map.get(cid) || { count: 0, storedBytes: 0, originalBytes: 0 };
      prev.count += 1;
      prev.storedBytes += f.encryptedSize || 0;
      prev.originalBytes += f.originalSize || 0;
      map.set(cid, prev);
    }
    return map;
  }, [files]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((f) => {
      const resolvedCard = f.cardId || inferCardIdFromFile(f.originalName, f.mimeType);
      if (selectedCardId && resolvedCard !== selectedCardId) return false;
      if (categoryFilter !== 'semua' && f.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        f.originalName.toLowerCase().includes(q) ||
        f.mimeType.toLowerCase().includes(q) ||
        f.sha256.toLowerCase().includes(q)
      );
    });
  }, [files, selectedCardId, categoryFilter, searchQuery]);

  const cardNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const card of allMenuCards) {
      map.set(card.cardId, card.name);
    }
    return map;
  }, [allMenuCards]);

  const globalSearchResults = useMemo(() => {
    const raw = globalSearchQuery.trim().toLowerCase();
    if (!raw) return [];
    const tokens = raw.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];
    return files
      .map((file) => {
        const resolvedCardId =
          file.cardId || inferCardIdFromFile(file.originalName, file.mimeType);
        const cardLabel = cardNameMap.get(resolvedCardId) || 'Data Pribadi';
        return { file, resolvedCardId, cardLabel };
      })
      .filter(({ file, resolvedCardId, cardLabel }) => {
        const haystack = [
          file.originalName,
          cardLabel,
          resolvedCardId,
          file.category,
          file.mimeType,
          file.entryKind || '',
          file.sha256,
        ]
          .join(' ')
          .toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      });
  }, [files, globalSearchQuery, cardNameMap]);

  const openGlobalSearch = useCallback(() => {
    setGlobalSearchQuery('');
    setGlobalSearchOpen(true);
  }, []);

  const openCardFromSearch = useCallback((cardId: string) => {
    setCategoryFilter('semua');
    setSearchQuery('');
    setGlobalSearchOpen(false);
    setSection('vault');
    setSelectedCardId(cardId);
    if (typeof window !== 'undefined') {
      if (
        modalHistoryPushedRef.current &&
        window.history.state?.brankasNav === true &&
        window.history.state?.layer === 'modal'
      ) {
        modalHistoryPushedRef.current = false;
        window.history.replaceState({ brankasNav: true, layer: 'card', detail: cardId }, '');
      } else {
        modalHistoryPushedRef.current = false;
        window.history.pushState({ brankasNav: true, layer: 'card', detail: cardId }, '');
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || isFeatureLocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openGlobalSearch();
      } else if (e.key === 'Escape' && globalSearchOpen) {
        const m = modalStateRef.current;
        if (
          !m.selectedFile &&
          !m.deleteTarget &&
          !m.decryptedViewer &&
          !m.mediaPreviewTarget &&
          !m.longPressTarget
        ) {
          setGlobalSearchOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFeatureLocked, globalSearchOpen, openGlobalSearch]);

  useEffect(() => {
    if (!passphrase) {
      clearThumbnailUrlCache();
      setMediaPreviewTarget(null);
    }
  }, [passphrase]);

  const stats = useMemo(() => {
    let originalTotal = 0;
    let storedTotal = 0;
    for (const f of files) {
      originalTotal += f.originalSize || 0;
      storedTotal += f.encryptedSize || 0;
    }
    const savedBytes = Math.max(0, originalTotal - storedTotal);
    const savingsPct = calcSavingsPercent(originalTotal, storedTotal);
    return {
      count: files.length,
      originalTotal,
      storedTotal,
      savedBytes,
      savingsPct,
    };
  }, [files]);

  const decryptAndVerifyBytes = async (file: VaultFileRecord): Promise<Uint8Array> => {
    if (!passphrase) {
      setPassModalOpen(true);
      throw new Error('Brankas masih terkunci. Silakan masukkan kata sandi brankas.');
    }

    let encryptedBytes: Uint8Array | null = null;

    // 1. Instant decryption path for items stored in Brankas Cloud (Firestore inlineCiphertext)
    if (file.inlineCiphertext) {
      encryptedBytes = base64ToBytes(file.inlineCiphertext);
    } else {
      const cached = await getCachedEncryptedContainer(file.fileId);

      if (!navigator.onLine) {
        if (cached) {
          encryptedBytes = cached;
        } else {
          throw new Error(
            'Perangkat sedang offline dan file ini belum pernah diunduh atau dicache di perangkat ini.'
          );
        }
      } else {
        try {
          let token = accessToken;
          if (!token) {
            token = await onRefreshDriveAuth();
          }
          if (!token) {
            if (cached) {
              encryptedBytes = cached;
            } else {
              throw new Error(
                'Izin akses Google Drive diperlukan untuk mengambil file dari Drive.'
              );
            }
          } else {
            try {
              encryptedBytes = await downloadEncryptedBlobFromDrive(token, file.driveFileId);
            } catch (err) {
              if (err instanceof DriveAuthExpiredError) {
                const refreshed = await onRefreshDriveAuth();
                if (!refreshed) throw err;
                encryptedBytes = await downloadEncryptedBlobFromDrive(refreshed, file.driveFileId);
              } else {
                throw err;
              }
            }
            void cacheEncryptedContainer(file.fileId, encryptedBytes);
          }
        } catch (err) {
          if (cached) {
            encryptedBytes = cached;
          } else {
            throw err;
          }
        }
      }
    }

    const { payload, algo } = await decryptVaultContainer(encryptedBytes, passphrase);
    const restoredBytes = decompressLossless(payload, algo);

    const actualHash = await computeSha256Hex(restoredBytes);
    if (actualHash !== file.sha256) {
      throw new Error(
        'Pemeriksaan SHA-256 gagal: hasil dekripsi tidak identik dengan checksum asli.'
      );
    }
    return restoredBytes;
  };

  const handleDownloadFile = async (file: VaultFileRecord) => {
    setStatusNotice(null);
    if (!passphrase) {
      setPassModalOpen(true);
      return;
    }

    setDownloadingId(file.fileId);
    setLongPressAction('download');
    try {
      const restoredBytes = await decryptAndVerifyBytes(file);
      const copyBuffer = new Uint8Array(restoredBytes.byteLength);
      copyBuffer.set(restoredBytes);
      const blob = new Blob([copyBuffer.buffer], {
        type: file.mimeType || 'application/octet-stream',
      });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = file.originalName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);

      setLongPressTarget(null);
      setStatusNotice({
        type: 'success',
        message: `${file.originalName} berhasil didekripsi, didekompresi, dan diverifikasi SHA-256 (100% identik dengan file asli).`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mendekripsi atau mengunduh file.',
      });
    } finally {
      setDownloadingId(null);
      setLongPressAction(null);
    }
  };

  const handleCopyFile = async (file: VaultFileRecord) => {
    setStatusNotice(null);
    if (!passphrase) {
      setLongPressTarget(null);
      setPassModalOpen(true);
      return;
    }

    setDownloadingId(file.fileId);
    setLongPressAction('copy');
    try {
      const restoredBytes = await decryptAndVerifyBytes(file);
      const isTextLike =
        file.entryKind === 'url' ||
        file.entryKind === 'html' ||
        file.entryKind === 'note' ||
        file.mimeType.startsWith('text/') ||
        file.mimeType === 'application/json' ||
        file.mimeType === 'image/svg+xml';

      if (isTextLike) {
        const text = new TextDecoder().decode(restoredBytes);
        await navigator.clipboard.writeText(text);
        setLongPressTarget(null);
        setStatusNotice({
          type: 'success',
          message: `Isi "${file.originalName}" berhasil didekripsi dan disalin ke clipboard.`,
        });
        return;
      }

      if (
        file.mimeType.startsWith('image/') &&
        typeof ClipboardItem !== 'undefined' &&
        navigator.clipboard?.write
      ) {
        try {
          const copyBuffer = new Uint8Array(restoredBytes.byteLength);
          copyBuffer.set(restoredBytes);
          const rawBlob = new Blob([copyBuffer.buffer], { type: file.mimeType });
          const pngBlob: Blob =
            file.mimeType === 'image/png'
              ? rawBlob
              : await new Promise<Blob>((resolve, reject) => {
                  const img = new Image();
                  const url = URL.createObjectURL(rawBlob);
                  img.onload = () => {
                    const canvas = document.createElement('canvas');
                    canvas.width = img.naturalWidth || img.width;
                    canvas.height = img.naturalHeight || img.height;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) {
                      URL.revokeObjectURL(url);
                      reject(new Error('Canvas context unavailable'));
                      return;
                    }
                    ctx.drawImage(img, 0, 0);
                    canvas.toBlob((out) => {
                      URL.revokeObjectURL(url);
                      if (out) resolve(out);
                      else reject(new Error('Gagal mengonversi gambar'));
                    }, 'image/png');
                  };
                  img.onerror = () => {
                    URL.revokeObjectURL(url);
                    reject(new Error('Gagal memuat gambar'));
                  };
                  img.src = url;
                });
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
          setLongPressTarget(null);
          setStatusNotice({
            type: 'success',
            message: `Gambar "${file.originalName}" berhasil didekripsi dan disalin ke clipboard.`,
          });
          return;
        } catch {
          // Fall back to metadata copy below when browser/iframe restricts binary clipboard
        }
      }

      await navigator.clipboard.writeText(
        `${file.originalName} (${formatBytes(file.originalSize)}) · SHA-256: ${file.sha256}`
      );
      setLongPressTarget(null);
      setStatusNotice({
        type: 'success',
        message: `File "${file.originalName}" terverifikasi. Info & checksum SHA-256 disalin ke clipboard (gunakan Unduh untuk menyimpan file biner).`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyalin file ke clipboard.',
      });
    } finally {
      setDownloadingId(null);
      setLongPressAction(null);
    }
  };

  const handleShareFile = async (file: VaultFileRecord) => {
    setStatusNotice(null);
    if (!passphrase) {
      setLongPressTarget(null);
      setPassModalOpen(true);
      return;
    }

    setDownloadingId(file.fileId);
    setLongPressAction('share');
    try {
      const restoredBytes = await decryptAndVerifyBytes(file);
      const copyBuffer = new Uint8Array(restoredBytes.byteLength);
      copyBuffer.set(restoredBytes);
      const restoredFile = new File([copyBuffer.buffer], file.originalName, {
        type: file.mimeType || 'application/octet-stream',
      });

      const navShare = navigator.share?.bind(navigator);
      const canShareFiles =
        typeof navigator.canShare === 'function' && navigator.canShare({ files: [restoredFile] });

      if (navShare && canShareFiles) {
        await navShare({
          title: file.originalName,
          files: [restoredFile],
        });
        setLongPressTarget(null);
        setStatusNotice({
          type: 'success',
          message: `"${file.originalName}" siap dibagikan.`,
        });
        return;
      }

      if (
        navShare &&
        (file.entryKind === 'url' || file.entryKind === 'html' || file.entryKind === 'note')
      ) {
        const text = new TextDecoder().decode(restoredBytes);
        await navShare({
          title: file.originalName,
          text,
        });
        setLongPressTarget(null);
        setStatusNotice({
          type: 'success',
          message: `"${file.originalName}" berhasil dibagikan.`,
        });
        return;
      }

      // Graceful fallback when native Web Share API is unavailable or blocked inside iframe
      if (file.entryKind === 'url' || file.entryKind === 'note' || file.entryKind === 'html') {
        const text = new TextDecoder().decode(restoredBytes);
        await navigator.clipboard.writeText(text);
        setLongPressTarget(null);
        setStatusNotice({
          type: 'success',
          message: `Browser tidak mendukung dialog berbagi langsung; isi "${file.originalName}" telah disalin ke clipboard agar mudah dibagikan.`,
        });
      } else {
        await navigator.clipboard.writeText(
          `${file.originalName} (${formatBytes(file.originalSize)}) · SHA-256: ${file.sha256}`
        );
        setLongPressTarget(null);
        setStatusNotice({
          type: 'success',
          message: `Berbagi file langsung belum didukung browser ini. Info "${file.originalName}" disalin—gunakan tombol Unduh untuk mengirim file.`,
        });
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setLongPressTarget(null);
        return;
      }
      setStatusNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membagikan file.',
      });
    } finally {
      setDownloadingId(null);
      setLongPressAction(null);
    }
  };

  const handleViewDecryptedText = async (file: VaultFileRecord) => {
    setStatusNotice(null);
    if (!passphrase) {
      setPassModalOpen(true);
      return;
    }
    setDownloadingId(file.fileId);
    try {
      const restoredBytes = await decryptAndVerifyBytes(file);
      const text = new TextDecoder().decode(restoredBytes);
      const kind: 'url' | 'html' | 'note' =
        file.entryKind === 'url' || file.entryKind === 'html' || file.entryKind === 'note'
          ? file.entryKind
          : file.mimeType === 'text/html'
          ? 'html'
          : 'note';
      setDecryptedViewer({ file, text, kind });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuka item terenkripsi.',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  // Restore any open file details drawer / media preview / text viewer after page refresh
  const promptedUnlockForRestoreRef = useRef(false);
  useEffect(() => {
    if (filesLoading) return;
    const pending = pendingOverlayRestoreRef.current;
    if (!pending.selectedFileId && !pending.mediaFileId && !pending.textFileId) return;

    if (pending.selectedFileId) {
      const target = files.find((f) => f.fileId === pending.selectedFileId) || null;
      pending.selectedFileId = null;
      if (target) {
        setSelectedFile(target);
      }
    }

    if (pending.mediaFileId || pending.textFileId) {
      if (!passphrase) {
        if (!promptedUnlockForRestoreRef.current) {
          promptedUnlockForRestoreRef.current = true;
          setPassModalOpen(true);
        }
        return;
      }

      if (pending.mediaFileId) {
        const mediaId = pending.mediaFileId;
        pending.mediaFileId = null;
        const target = files.find((f) => f.fileId === mediaId) || null;
        if (target && isMediaPreviewable(target)) {
          setMediaPreviewTarget(target);
        }
      }

      if (pending.textFileId) {
        const textId = pending.textFileId;
        pending.textFileId = null;
        const target = files.find((f) => f.fileId === textId) || null;
        if (target) {
          void handleViewDecryptedText(target);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filesLoading, files, passphrase]);

  // Silent background thumbnail backfill for Drive-only photos/videos missing encryptedThumb
  const thumbBackfillAttemptedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (filesLoading || !passphrase || !accessToken || isFeatureLocked) return;

    const candidates = files
      .filter(
        (f) =>
          !f.encryptedThumb &&
          !f.inlineCiphertext &&
          f.driveFileId &&
          f.driveFileId !== 'firestore_inline' &&
          f.storageProvider !== 'firestore' &&
          isMediaPreviewable(f) &&
          f.originalSize <= 25 * 1024 * 1024 &&
          !thumbBackfillAttemptedRef.current.has(f.fileId)
      )
      .slice(0, 10);

    if (candidates.length === 0) return;

    let cancelled = false;
    const runBackfill = async () => {
      for (const file of candidates) {
        if (cancelled) break;
        thumbBackfillAttemptedRef.current.add(file.fileId);
        try {
          let encryptedBytes = await getCachedEncryptedContainer(file.fileId);
          if (!encryptedBytes) {
            if (!navigator.onLine) continue;
            encryptedBytes = await downloadEncryptedBlobFromDrive(accessToken, file.driveFileId);
            void cacheEncryptedContainer(file.fileId, encryptedBytes);
          }
          if (cancelled) break;
          const { payload, algo } = await decryptVaultContainer(encryptedBytes, passphrase);
          const restoredBytes = decompressLossless(payload, algo);
          const copyBuffer = new Uint8Array(restoredBytes.byteLength);
          copyBuffer.set(restoredBytes);
          const blob = new Blob([copyBuffer.buffer], {
            type: file.mimeType || 'application/octet-stream',
          });
          const thumb = await generateEncryptedMediaThumbnail(
            blob,
            file.mimeType,
            file.originalName,
            passphrase
          );
          if (thumb && !cancelled) {
            await saveVaultFileThumb(file.fileId, thumb);
          }
        } catch (err) {
          if (err instanceof DriveAuthExpiredError) {
            // Stop silently if token expired so we never force a popup
            break;
          }
          // Non-fatal: individual files can still generate thumb when manually opened
        }
      }
    };

    void runBackfill();
    return () => {
      cancelled = true;
    };
  }, [files, filesLoading, passphrase, accessToken, isFeatureLocked]);

  const handleConfirmDeleteFile = async () => {
    const target = deleteTarget;
    if (!target) return;

    setIsDeleting(true);
    setStatusNotice(null);

    const isFirestoreOnly =
      target.storageProvider === 'firestore' ||
      target.driveFileId === 'firestore_inline';

    try {
      await deleteVaultFileRecord(target.fileId);

      if (selectedFile?.fileId === target.fileId) {
        setSelectedFile(null);
      }
      if (mediaPreviewTarget?.fileId === target.fileId) {
        setMediaPreviewTarget(null);
      }
      if (decryptedViewer?.file.fileId === target.fileId) {
        setDecryptedViewer(null);
      }
      setDeleteTarget(null);

      void removeCachedEncryptedContainer(target.fileId);

      if (!isFirestoreOnly && target.driveFileId && target.driveFileId !== 'firestore_inline') {
        if (accessToken) {
          void deleteDriveFile(accessToken, target.driveFileId).catch(() => {
            enqueuePendingDriveDelete(userUid, target.driveFileId);
          });
        } else {
          enqueuePendingDriveDelete(userUid, target.driveFileId);
        }
      }

      setStatusNotice({
        type: 'success',
        message: isFirestoreOnly
          ? `${target.originalName} telah dihapus dari Brankas Cloud.`
          : accessToken
          ? `${target.originalName} telah dihapus dari Google Drive dan indeks brankas.`
          : `${target.originalName} telah dihapus dari brankas.`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menghapus file.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConfirmDeleteCard = async () => {
    if (!deleteCardTarget) return;
    setIsDeletingCard(true);
    try {
      await deleteVaultCardRecord(deleteCardTarget.cardId);
      if (selectedCardId === deleteCardTarget.cardId) {
        setSelectedCardId(null);
      }
      setDeleteCardTarget(null);
      setStatusNotice({
        type: 'success',
        message: `Kartu "${deleteCardTarget.name}" telah dihapus.`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menghapus kartu.',
      });
    } finally {
      setIsDeletingCard(false);
    }
  };

  const handleUpdatePassphrase = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassChangeMsg(null);
    if (newPass.length < 8) {
      setPassChangeMsg('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPass !== confirmNewPass) {
      setPassChangeMsg('Konfirmasi kata sandi tidak sama.');
      return;
    }
    setIsChangingPass(true);
    try {
      const canary = await createPassphraseCanary(newPass);
      await saveVaultConfig(
        userUid,
        canary.canaryCiphertext,
        canary.canarySalt,
        canary.canaryIv,
        vaultConfig?.driveFolderId || ''
      );
      await onSetPassphrase(newPass, canary);
      setNewPass('');
      setConfirmNewPass('');
      setPassChangeMsg(
        'Kata sandi brankas diperbarui untuk file berikutnya. Catatan: file lama tetap memakai kata sandi saat file tersebut diunggah.'
      );
    } catch (err) {
      setPassChangeMsg(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.');
    } finally {
      setIsChangingPass(false);
    }
  };

  const handleOpenMediaPreview = useCallback(
    (file: VaultFileRecord) => {
      setStatusNotice(null);
      if (!passphrase) {
        setPassModalOpen(true);
        return;
      }
      setMediaPreviewTarget(file);
    },
    [passphrase]
  );

  const navItems: { id: ActiveSection; label: string; icon: React.ReactNode; show: boolean }[] = [
    {
      id: 'vault',
      label: 'Kartu Berangkas',
      icon: <FolderLock className="w-4 h-4" />,
      show: true,
    },
    {
      id: 'members',
      label: 'Anggota Masuk',
      icon: <Users className="w-4 h-4" />,
      show: isOwner,
    },
    {
      id: 'admin_settings',
      label: 'Tampilan & Tata Letak',
      icon: <SlidersHorizontal className="w-4 h-4" />,
      show: isOwner,
    },
    {
      id: 'security',
      label: 'Kunci & Google Drive',
      icon: <KeyRound className="w-4 h-4" />,
      show: true,
    },
  ];

  const activeMembersCount = members.filter((m) => m.enabled).length;
  const pendingMembersCount = members.filter((m) => !m.enabled).length;

  const isTextPreviewable = (file: VaultFileRecord) =>
    file.entryKind === 'url' ||
    file.entryKind === 'html' ||
    file.entryKind === 'note' ||
    file.mimeType === 'text/html' ||
    file.mimeType === 'text/plain';

  const handleFeatureInterceptCapture = (e: React.SyntheticEvent<HTMLDivElement>) => {
    if (!isFeatureLocked || qrisModalOpen || forgotModalOpen || loginModalOpen) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-guest-allow="true"]') || target?.closest('[data-guest-modal="true"]')) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    ) {
      target.blur();
    }
    setQrisModalOpen(true);
  };

  return (
    <div
      onClickCapture={handleFeatureInterceptCapture}
      onFocusCapture={handleFeatureInterceptCapture}
      className="min-h-dvh w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex"
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white dark:bg-[#0E1420] border-r border-slate-200 dark:border-slate-800/80 shrink-0">
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
            {appSettings.brandTitle}
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {navItems
            .filter((item) => item.show)
            .map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openSection(item.id)}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'members' && pendingMembersCount > 0 && (
                    <span className="font-mono text-xs text-amber-600 dark:text-amber-400 tabular-nums">
                      {pendingMembersCount} OFF
                    </span>
                  )}
                </button>
              );
            })}

          {/* Quick Card Shortcuts in Sidebar */}
          <div className="pt-5 mt-5 border-t border-slate-200 dark:border-slate-800/80">
            <p className="px-3.5 text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
              Kartu Menu
            </p>
            <div className="space-y-0.5">
              {allMenuCards.map((card) => {
                const active = section === 'vault' && selectedCardId === card.cardId;
                const count = cardMetrics.get(card.cardId)?.count ?? 0;
                return (
                  <button
                    key={card.cardId}
                    type="button"
                    onClick={() => openCard(card.cardId)}
                    className={`w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/40 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span className="truncate">{card.name}</span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {count}
                    </span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setEditingCard(null);
                  setCreateCardOpen(true);
                }}
                className="w-full flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Kartu Baru</span>
              </button>
            </div>
          </div>
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800/80 space-y-3">
          <div className="text-xs">
            <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{userName}</p>
            <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {userEmail}
            </p>
            <p
              className={`text-[11px] font-medium mt-1 ${
                isOwner || isAccessActive
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {isOwner
                ? 'Admin Aplikasi'
                : isAccessActive
                ? 'Anggota Aktif'
                : isGuest
                ? 'Tamu (Belum Masuk)'
                : 'Menunggu Aktivasi (OFF)'}
            </p>
          </div>

          <button
            type="button"
            data-guest-allow={isPendingActivation ? 'true' : undefined}
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar Akun
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white dark:bg-[#0E1420] h-full border-r border-slate-200 dark:border-slate-800 flex flex-col z-10 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
                {appSettings.brandTitle}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {navItems
                .filter((item) => item.show)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      openSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer ${
                      section === item.id
                        ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div>
                <p className="text-xs font-medium text-slate-900 dark:text-white truncate">{userName}</p>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mb-1">
                  {userEmail}
                </p>
                <p
                  className={`text-[11px] ${
                    isOwner || isAccessActive
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {isOwner
                    ? 'Admin Aplikasi'
                    : isAccessActive
                    ? 'Anggota Aktif'
                    : isGuest
                    ? 'Tamu (Belum Masuk)'
                    : 'Menunggu Aktivasi (OFF)'}
                </p>
              </div>
              <div data-guest-allow="true">
                <PWAInstallButton variant="menu" />
              </div>
              <button
                type="button"
                data-guest-allow={isPendingActivation ? 'true' : undefined}
                onClick={onLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar Akun
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 max-w-full">
        {/* Top Bar with Colorful Translucent Glass + Grid Toggle + ChatGPT-style Settings Popup Button */}
        <header
          className={`${
            isInsideCard
              ? 'min-h-10 sm:min-h-11 px-2 sm:px-4'
              : 'min-h-12 sm:min-h-14 px-2.5 sm:px-6'
          } vault-topbar-glass flex items-center justify-between gap-1.5 sm:gap-4 sticky top-0 z-30 w-full max-w-full`}
        >
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka navigasi"
              className={`lg:hidden ${
                isInsideCard ? 'p-1 rounded-lg' : 'p-1.5 sm:p-2 rounded-xl'
              } text-white bg-white/15 border border-white/30 hover:bg-white/25 cursor-pointer shrink-0`}
            >
              <Menu className={isInsideCard ? 'w-4 h-4' : 'w-4 h-4 sm:w-5 sm:h-5'} />
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm text-white/85 min-w-0 truncate">
              <button
                type="button"
                onClick={goHome}
                className="font-bold text-white hover:text-emerald-100 cursor-pointer truncate"
              >
                {appSettings.brandTitle}
              </button>
              <span className="hidden sm:inline shrink-0" aria-hidden="true">/</span>
              <span className="hidden sm:inline truncate font-medium text-white">
                {section === 'vault'
                  ? activeCard
                    ? activeCard.name
                    : 'Semua Kartu'
                  : section === 'members'
                  ? 'Anggota Masuk'
                  : section === 'admin_settings'
                  ? 'Tampilan & Tata Letak'
                  : 'Kunci & Drive'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Global Search Trigger Button (searches across all folders) */}
            <button
              type="button"
              onClick={openGlobalSearch}
              title="Cari semua file di semua folder (Ctrl+K)"
              aria-label="Cari semua file"
              className={`inline-flex items-center gap-1.5 ${
                isInsideCard ? 'p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg' : 'p-2 sm:px-3 sm:py-2 rounded-xl'
              } text-xs font-semibold text-white bg-white/15 border border-white/35 hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap shrink-0`}
            >
              <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
              <span className="hidden md:inline">Cari</span>
            </button>

            {/* Grid / List Layout Toggle Button at Top */}
            {section === 'vault' && (
              <button
                type="button"
                onClick={() => {
                  if (activeCard) {
                    setFolderViewMode((m) => (m === 'grid' ? 'list' : 'grid'));
                  } else {
                    setLayoutMode((m) => (m === 'grid' ? 'list' : 'grid'));
                  }
                }}
                title={
                  (activeCard ? folderViewMode : layoutMode) === 'grid'
                    ? 'Ubah ke tampilan daftar menurun'
                    : 'Ubah ke tampilan grid ikon'
                }
                aria-label="Ubah tata letak grid atau daftar"
                className={`inline-flex items-center gap-1.5 ${
                  isInsideCard ? 'p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg' : 'p-2 sm:px-3 sm:py-2 rounded-xl'
                } text-xs font-semibold text-white bg-white/15 border border-white/35 hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap shrink-0`}
              >
                {(activeCard ? folderViewMode : layoutMode) === 'grid' ? (
                  <>
                    <LayoutGrid className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
                    <span className="hidden sm:inline">Grid</span>
                  </>
                ) : (
                  <>
                    <List className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
                    <span className="hidden sm:inline">Daftar</span>
                  </>
                )}
              </button>
            )}

            {/* ChatGPT-style Settings Popup Trigger Button */}
            <button
              type="button"
              onClick={() => setSettingsPopupOpen(true)}
              title="Pengaturan Aplikasi"
              aria-label="Buka popup pengaturan"
              className={`inline-flex items-center gap-1.5 ${
                isInsideCard ? 'p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg' : 'p-2 sm:px-3 sm:py-2 rounded-xl'
              } text-xs font-semibold text-white bg-white/15 border border-white/35 hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap shrink-0`}
            >
              <MoreHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <SlidersHorizontal className="w-3.5 h-3.5 hidden sm:inline" />
            </button>

            {/* Auth / Pending-Logout / Drive Authorization Button */}
            {isGuest && onRequestGoogleSignIn ? (
              <button
                type="button"
                data-guest-allow="true"
                onClick={() => {
                  setLoginFeedback(null);
                  setCopiedLoginDomain(false);
                  setLoginModalOpen(true);
                }}
                disabled={isSigningIn}
                title="Masuk dengan akun Google"
                className={`inline-flex items-center gap-1 ${
                  isInsideCard ? 'px-2 py-1 rounded-lg' : 'px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl'
                } text-[11px] sm:text-xs font-bold text-slate-900 bg-white border border-white/60 hover:bg-emerald-50 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="sm:hidden">{isSigningIn ? '...' : 'Masuk'}</span>
                <span className="hidden sm:inline">{isSigningIn ? 'Masuk...' : 'Masuk Akun'}</span>
              </button>
            ) : isPendingActivation ? (
              <button
                type="button"
                data-guest-allow="true"
                onClick={onLogout}
                title={`Masuk sebagai ${userEmail} (Menunggu Aktivasi Admin). Klik untuk keluar atau ganti akun.`}
                className={`inline-flex items-center gap-1 ${
                  isInsideCard ? 'px-2 py-1 rounded-lg' : 'px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl'
                } text-[11px] sm:text-xs font-bold text-amber-950 bg-amber-300 border border-amber-500 hover:bg-amber-200 transition-colors cursor-pointer whitespace-nowrap shrink-0`}
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Keluar</span>
              </button>
            ) : (
              !accessToken &&
              !driveRemembered && (
                <button
                  type="button"
                  onClick={() => void onRefreshDriveAuth()}
                  title="Hubungkan izin Google Drive sekali untuk unggah otomatis dan unduh file"
                  className={`inline-flex items-center gap-1 ${
                    isInsideCard ? 'px-2 py-1 rounded-lg' : 'px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl'
                  } text-[11px] sm:text-xs font-bold text-slate-900 bg-amber-300 border-2 border-amber-600 hover:bg-amber-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 vault-3d-preserve`}
                >
                  <HardDrive className="w-3.5 h-3.5 shrink-0" />
                  <span className="md:hidden">Drive</span>
                  <span className="hidden md:inline">Hubungkan Drive</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => {
                if (!passphrase) {
                  setPassModalOpen(true);
                } else {
                  setUploadOpen(true);
                }
              }}
              className={`inline-flex items-center gap-1.5 ${
                isInsideCard
                  ? 'px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs'
                  : 'px-2.5 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs sm:text-sm'
              } font-semibold vault-btn-save transition-colors cursor-pointer whitespace-nowrap shrink-0`}
            >
              <Upload className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="hidden sm:inline">Unggah File</span>
              <span className="sm:hidden">Unggah</span>
            </button>

            <div data-guest-allow="true" className="hidden sm:block shrink-0">
              <PWAInstallButton variant="topbar" />
            </div>

            {/* Small Coffee-Icon QRIS Button at far right of top bar */}
            <button
              type="button"
              data-guest-allow="true"
              onClick={() => setQrisModalOpen(true)}
              title="Uang Kopi · Tampilkan QRIS"
              aria-label="Tampilkan QRIS Uang Kopi"
              className={`inline-flex items-center gap-1.5 ${
                isInsideCard ? 'p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg' : 'p-2 sm:px-3 sm:py-2 rounded-xl'
              } text-xs font-bold text-amber-100 bg-amber-500/20 border border-amber-300/45 hover:bg-amber-500/35 transition-colors cursor-pointer whitespace-nowrap shrink-0`}
            >
              <Coffee className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-300" />
              <span className="hidden sm:inline">QRIS</span>
            </button>
          </div>
        </header>

        {/* Distinct Top Admin Command Bar (Visible ONLY to kangbas9411@gmail.com & tomyabdy@gmail.com) */}
        {isOwner && (
          <div
            className={`bg-emerald-950/95 dark:bg-emerald-950/90 border-b border-emerald-500/40 text-white w-full max-w-full ${
              isInsideCard ? 'px-2.5 sm:px-4 py-1' : 'px-3 sm:px-6 py-2'
            }`}
          >
            <div
              className={
                isInsideCard
                  ? 'flex items-center justify-between gap-2 min-w-0'
                  : 'max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2'
              }
            >
              <div
                className={`flex items-center gap-1.5 min-w-0 ${
                  isInsideCard ? 'text-[10px] sm:text-xs' : 'text-xs'
                }`}
              >
                <ShieldCheck
                  className={`${
                    isInsideCard ? 'w-3.5 h-3.5' : 'w-4 h-4'
                  } text-emerald-400 shrink-0`}
                />
                <span className="font-bold tracking-wide uppercase text-emerald-300 shrink-0">
                  {isInsideCard ? 'Admin' : 'Mode Admin'}
                </span>
                <span
                  className={`${
                    isInsideCard ? 'hidden md:inline' : 'inline'
                  } text-emerald-100/75 truncate font-mono`}
                >
                  {userEmail}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={goHome}
                  className={`inline-flex items-center gap-1 ${
                    isInsideCard
                      ? 'px-2 py-0.5 text-[10px] sm:text-[11px] rounded-md'
                      : 'px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs rounded-lg'
                  } font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    section === 'vault'
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                      : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                  }`}
                >
                  <FolderLock className="w-3 h-3 shrink-0" />
                  <span>Berangkas</span>
                </button>

                <button
                  type="button"
                  onClick={() => openSection('members')}
                  className={`inline-flex items-center gap-1 ${
                    isInsideCard
                      ? 'px-2 py-0.5 text-[10px] sm:text-[11px] rounded-md'
                      : 'px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs rounded-lg'
                  } font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    section === 'members'
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                      : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                  }`}
                >
                  <Users className="w-3 h-3 shrink-0" />
                  <span>
                    Anggota ({members.length}
                    {pendingMembersCount > 0 ? ` · ${pendingMembersCount} OFF` : ''})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => openSection('admin_settings')}
                  className={`inline-flex items-center gap-1 ${
                    isInsideCard
                      ? 'px-2 py-0.5 text-[10px] sm:text-[11px] rounded-md'
                      : 'px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs rounded-lg'
                  } font-semibold border transition-colors cursor-pointer ${
                    section === 'admin_settings'
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                      : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3 shrink-0" />
                  <span className="sm:hidden">Tampilan</span>
                  <span className="hidden sm:inline">Pengaturan Tampilan &amp; Tata Letak</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Body */}
        <main
          className={
            isInsideCard
              ? 'flex-1 flex flex-col p-0 pb-[env(safe-area-inset-bottom)] w-full min-w-0 space-y-0'
              : 'flex-1 p-3 sm:p-6 lg:p-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-w-7xl w-full min-w-0 mx-auto space-y-4 sm:space-y-6'
          }
        >
          {/* Signed-in Pending Activation Notice Strip (QRIS + Switch Account allowed; all vault features gated behind QRIS) */}
          {isPendingActivation && (
            <div
              className={`${
                isInsideCard ? 'p-3 rounded-none border-x-0 border-t-0' : 'p-3.5 sm:p-4 rounded-2xl'
              } bg-amber-50 dark:bg-amber-500/10 border-2 border-amber-400/75 dark:border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 mt-0.5 shrink-0" />
                <div className="text-xs text-slate-800 dark:text-slate-200 min-w-0">
                  <p className="font-bold text-slate-900 dark:text-white break-words">
                    Akun Masuk: <span className="font-mono">{userEmail}</span> · Status: OFF (Belum Aktif)
                  </p>
                  <p className="text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">
                    Akun Google Anda sudah tercatat. Fitur brankas terkunci sampai admin mengaktifkan akses Anda. Silakan lakukan pembayaran QRIS atau klik menu mana saja untuk membuka QRIS.
                  </p>
                </div>
              </div>
              <div data-guest-allow="true" className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setQrisModalOpen(true)}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl vault-btn-save cursor-pointer whitespace-nowrap"
                >
                  <Coffee className="w-3.5 h-3.5" />
                  <span>QRIS &amp; Kirim Bukti</span>
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl vault-btn-secondary cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Ganti Akun</span>
                </button>
              </div>
            </div>
          )}

          {/* Inline Passphrase Setup / Unlock Banner (active signed-in users only) */}
          {!isFeatureLocked && configLoaded && !passphrase && (
            <div
              className={`${
                isInsideCard ? 'p-3 rounded-none border-x-0 border-t-0' : 'p-3.5 sm:p-4 rounded-2xl'
              } bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                <div className="text-xs text-slate-700 dark:text-slate-300 min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {vaultConfig
                      ? 'Brankas Enkripsi Masih Terkunci'
                      : 'Aktifkan Kata Sandi Enkripsi Brankas Anda'}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                    {vaultConfig
                      ? 'Masukkan kata sandi brankas untuk mengaktifkan unggahan terenkripsi dan dekripsi unduhan.'
                      : 'Buat kata sandi brankas (AES-256-GCM) sebelum mengunggah file pertama Anda ke Google Drive.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPassModalOpen(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl vault-btn-save transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
                {vaultConfig ? 'Buka Kunci Brankas' : 'Atur Kata Sandi Brankas'}
              </button>
            </div>
          )}

          {/* Inline Google Drive Connection Banner (shown only for active users if Drive has never been linked) */}
          {!isFeatureLocked && !accessToken && !driveRemembered && (
            <div
              className={`${
                isInsideCard ? 'p-3 rounded-none border-x-0 border-t-0' : 'p-3.5 sm:p-4 rounded-2xl'
              } bg-white dark:bg-slate-900 border-2 border-emerald-500/45 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <HardDrive className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <div className="text-xs text-slate-700 dark:text-slate-300 min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Hubungkan Google Drive (Cukup 1 Kali)
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                    Klik Hubungkan Drive sekali agar akun ini diingat permanen dan file Anda langsung dikompresi, dienkripsi, dan masuk ke folder BrankasDrive Vault.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void onRefreshDriveAuth()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl vault-btn-save transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <HardDrive className="w-3.5 h-3.5" />
                Hubungkan Google Drive
              </button>
            </div>
          )}

          {/* Persistent Background Upload & Resume Strip */}
          {!isFeatureLocked &&
            (uploadManager.isProcessing ||
              uploadManager.summary.pendingCount > 0 ||
              (uploadManager.summary.doneCount > 0 && !uploadOpen)) && (
              <div
                className={`${
                  isInsideCard
                    ? 'px-2.5 py-2 rounded-none border-x-0 border-t-0 border-b border-emerald-500/40'
                    : 'p-3 sm:p-3.5 rounded-2xl border-2 border-emerald-500/45 shadow-sm'
                } bg-white dark:bg-[#111827] flex flex-col sm:flex-row sm:items-center justify-between gap-2`}
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  {uploadManager.isProcessing ? (
                    <Loader2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 animate-spin mt-0.5 shrink-0" />
                  ) : uploadManager.summary.pendingCount > 0 ? (
                    <UploadCloud className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
                      {uploadManager.isProcessing
                        ? `Mengunggah di latar (${uploadManager.summary.doneCount}/${uploadManager.summary.total} file · ${uploadManager.summary.avgProgress}%)`
                        : uploadManager.summary.pendingCount > 0
                        ? `${uploadManager.summary.pendingCount} unggahan tersimpan siap dilanjutkan${
                            uploadManager.summary.hasResumableCheckpoint
                              ? ' (lanjut dari potongan terakhir)'
                              : ''
                          }`
                        : `${uploadManager.summary.doneCount} file selesai disimpan terenkripsi`}
                    </p>
                    {uploadManager.isProcessing && (
                      <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 transition-all duration-200"
                          style={{ width: `${uploadManager.summary.avgProgress}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!uploadManager.isProcessing && uploadManager.summary.pendingCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void uploadManager.startUpload()}
                      className="px-2.5 py-1 text-[11px] font-bold rounded-lg vault-btn-save cursor-pointer whitespace-nowrap"
                    >
                      Lanjutkan Unggah
                    </button>
                  )}
                  {(uploadManager.isProcessing || uploadManager.summary.pendingCount > 0) && (
                    <button
                      type="button"
                      onClick={() => setUploadOpen(true)}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded-lg vault-btn-secondary cursor-pointer whitespace-nowrap"
                    >
                      Lihat Antrean
                    </button>
                  )}
                  {!uploadManager.isProcessing &&
                    uploadManager.summary.pendingCount === 0 &&
                    uploadManager.summary.doneCount > 0 && (
                      <button
                        type="button"
                        onClick={uploadManager.clearFinished}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg vault-btn-secondary cursor-pointer whitespace-nowrap"
                      >
                        Tutup
                      </button>
                    )}
                </div>
              </div>
            )}

          {section === 'vault' && (
            <div className={isInsideCard ? 'min-w-0 w-full flex-1 flex flex-col' : 'space-y-4 sm:space-y-6 min-w-0'}>
              {/* Either 3D Solid Menu Cards Overview (with 4 summary stats) OR Selected Card Workspace (no 4 stats boxes) */}
              {!activeCard ? (
                <>
                  {/* Top Stats Strip - 3D Solid Rendered Blocks (Hidden when inside an opened card) */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 vault-3d-preserve">
                    <div className="bg-[#1D4ED8] text-white border border-blue-400/40 rounded-2xl p-3 sm:p-5 min-w-0 shadow-[0_5px_0_#1E3A8A,0_10px_18px_-6px_rgba(29,78,216,0.35)] sm:shadow-[0_7px_0_#1E3A8A,0_14px_24px_-6px_rgba(29,78,216,0.38)]">
                      <p className="text-[11px] sm:text-xs font-medium text-blue-100 truncate">
                        Total Item Brankas
                      </p>
                      <p className="font-display text-lg sm:text-2xl font-bold text-white tabular-nums mt-0.5 sm:mt-1.5 truncate">
                        {stats.count}
                      </p>
                      <p className="text-[10px] sm:text-xs text-blue-100/85 mt-0.5 sm:mt-1 truncate">
                        {allMenuCards.length} kartu aktif
                      </p>
                    </div>

                    <div className="bg-[#334155] text-white border border-slate-400/30 rounded-2xl p-3 sm:p-5 min-w-0 shadow-[0_5px_0_#0F172A,0_10px_18px_-6px_rgba(15,23,42,0.32)] sm:shadow-[0_7px_0_#0F172A,0_14px_24px_-6px_rgba(15,23,42,0.35)]">
                      <p className="text-[11px] sm:text-xs font-medium text-slate-200 truncate">
                        Ukuran Data Asli
                      </p>
                      <p className="font-display text-lg sm:text-2xl font-bold text-white font-mono tabular-nums mt-0.5 sm:mt-1.5 truncate">
                        {formatBytes(stats.originalTotal)}
                      </p>
                      <p className="text-[10px] sm:text-xs text-slate-300 mt-0.5 sm:mt-1 truncate">
                        Sebelum kompresi
                      </p>
                    </div>

                    <div className="bg-[#0E7490] text-white border border-cyan-300/35 rounded-2xl p-3 sm:p-5 min-w-0 shadow-[0_5px_0_#164E63,0_10px_18px_-6px_rgba(14,116,144,0.35)] sm:shadow-[0_7px_0_#164E63,0_14px_24px_-6px_rgba(14,116,144,0.38)]">
                      <p className="text-[11px] sm:text-xs font-medium text-cyan-100 truncate">
                        Terpakai (Cloud &amp; Drive)
                      </p>
                      <p className="font-display text-lg sm:text-2xl font-bold text-white font-mono tabular-nums mt-0.5 sm:mt-1.5 truncate">
                        {formatBytes(stats.storedTotal)}
                      </p>
                      <p className="text-[10px] sm:text-xs text-cyan-100/85 mt-0.5 sm:mt-1 truncate">
                        {driveQuota?.limit
                          ? `Kuota: ${formatBytes(driveQuota.usage ?? 0)} / ${formatBytes(
                              driveQuota.limit
                            )}`
                          : 'Kontainer .vlt terenkripsi'}
                      </p>
                    </div>

                    <div className="bg-[#047857] text-white border border-emerald-300/35 rounded-2xl p-3 sm:p-5 min-w-0 shadow-[0_5px_0_#064E3B,0_10px_18px_-6px_rgba(4,120,87,0.35)] sm:shadow-[0_7px_0_#064E3B,0_14px_24px_-6px_rgba(4,120,87,0.38)]">
                      <p className="text-[11px] sm:text-xs font-medium text-emerald-100 truncate">
                        Efisiensi Kompresi
                      </p>
                      <p className="font-display text-lg sm:text-2xl font-bold text-white font-mono tabular-nums mt-0.5 sm:mt-1.5 truncate">
                        {stats.savingsPct}%
                      </p>
                      <p className="text-[10px] sm:text-xs text-emerald-100/90 font-mono tabular-nums mt-0.5 sm:mt-1 truncate">
                        Hemat {formatBytes(stats.savedBytes)} lossless
                      </p>
                    </div>
                  </div>

                  <section className="space-y-3.5 sm:space-y-4 min-w-0">
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <h1 className="font-display text-base sm:text-xl font-bold text-slate-900 dark:text-white truncate">
                          Menu Kartu Berangkas
                        </h1>
                        <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          Pilih kategori untuk membuka isinya di Drive.
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCard(null);
                            setCreateCardOpen(true);
                          }}
                          className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Kartu Baru</span>
                        </button>

                        <div className="hidden sm:inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shrink-0">
                          <button
                            type="button"
                            onClick={() => setLayoutMode('grid')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                              layoutMode === 'grid'
                                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            <LayoutGrid className="w-3.5 h-3.5" />
                            Berjajar
                          </button>
                          <button
                            type="button"
                            onClick={() => setLayoutMode('list')}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                              layoutMode === 'list'
                                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            <List className="w-3.5 h-3.5" />
                            Menurun
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 6 Solid 3D Menu Cards + Custom Cards (2-column compact grid on mobile matching reference) */}
                    <div
                      className={`vault-3d-preserve ${
                        layoutMode === 'grid'
                          ? appSettings.gridColumns === '2'
                            ? 'grid grid-cols-2 gap-2.5 sm:gap-5'
                            : 'grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-5'
                          : 'grid grid-cols-1 gap-3 sm:gap-4'
                      }`}
                    >
                      {allMenuCards.map((card, index) => {
                        const metric = cardMetrics.get(card.cardId) || {
                          count: 0,
                          storedBytes: 0,
                          originalBytes: 0,
                        };
                        const theme = SOLID_CARD_THEMES[card.color];
                        const customObj = !card.isBuiltIn
                          ? customCards.find((c) => c.cardId === card.cardId)
                          : undefined;

                        return (
                          <div
                            key={card.cardId}
                            className={`group relative rounded-2xl text-white transition-all duration-150 min-w-0 ${
                              theme.bg
                            } ${theme.bgHover} ${theme.innerBorder} ${
                              theme.baseShadow
                            } hover:-translate-y-0.5 active:translate-y-1 ${
                              layoutMode === 'list'
                                ? 'p-3.5 sm:p-4 flex flex-row items-center justify-between gap-3 sm:gap-4'
                                : 'p-3 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-5'
                            }`}
                          >
                            {/* Top specular edge highlight for 3D depth */}
                            <div className="pointer-events-none absolute inset-x-3 sm:inset-x-4 top-1 h-[2px] rounded-full bg-white/30" />

                            <div
                              onClick={() => openCard(card.cardId)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  openCard(card.cardId);
                                }
                              }}
                              className={`cursor-pointer focus:outline-none ${
                                layoutMode === 'list'
                                  ? 'flex items-center gap-3 sm:gap-4 flex-1 min-w-0'
                                  : 'space-y-2.5 sm:space-y-4'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <Card3DIcon
                                  cardId={card.cardId}
                                  icon={card.icon}
                                  color={card.color}
                                  size={layoutMode === 'list' ? 'md' : 'responsive'}
                                />

                                {layoutMode === 'grid' && (
                                  <span
                                    className={`px-1.5 sm:px-2 py-0.5 rounded-md sm:rounded-lg font-mono text-[10px] sm:text-xs font-semibold text-white/90 tabular-nums ${theme.badgeBg}`}
                                  >
                                    {String(index + 1).padStart(2, '0')}
                                  </span>
                                )}
                              </div>

                              <div className="min-w-0">
                                <h2 className="font-display text-sm sm:text-lg font-bold text-white truncate">
                                  {card.name}
                                </h2>
                                <p className="text-[11px] sm:text-xs text-white/85 leading-snug sm:leading-relaxed mt-0.5 sm:mt-1 line-clamp-2">
                                  {card.description}
                                </p>
                              </div>
                            </div>

                            <div
                              className={`flex items-center justify-between gap-1.5 sm:gap-3 ${
                                layoutMode === 'list'
                                  ? 'shrink-0 sm:border-l sm:border-white/20 sm:pl-4'
                                  : 'pt-2 sm:pt-3 border-t border-white/20'
                              }`}
                            >
                              <div className="text-[11px] sm:text-xs text-white/90 font-mono tabular-nums flex items-center gap-1.5 min-w-0">
                                <span className="font-semibold truncate">{metric.count} item</span>
                                <span className="hidden sm:inline" aria-hidden="true">·</span>
                                <span className="hidden sm:inline">{formatBytes(metric.storedBytes)}</span>
                              </div>

                              <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                                {customObj && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingCard(customObj);
                                        setCreateCardOpen(true);
                                      }}
                                      aria-label={`Ubah kartu ${card.name}`}
                                      className="p-1 sm:p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-black/20 cursor-pointer"
                                    >
                                      <Pencil className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteCardTarget(customObj)}
                                      aria-label={`Hapus kartu ${card.name}`}
                                      className="p-1 sm:p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-black/25 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openCard(card.cardId)}
                                  aria-label={`Buka ${card.name}`}
                                  className="inline-flex items-center justify-center w-7 h-7 sm:w-auto sm:h-auto sm:gap-1 sm:px-3 sm:py-1.5 text-xs font-bold text-slate-900 bg-white hover:bg-slate-100 rounded-full sm:rounded-xl shadow-[0_2px_0_rgba(0,0,0,0.2)] cursor-pointer"
                                >
                                  <span className="hidden sm:inline">Buka</span>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {/* Card #6: Tambah Kartu Baru (Solid 3D Indigo Card) */}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCard(null);
                          setCreateCardOpen(true);
                        }}
                        className={`group relative text-left rounded-2xl text-white transition-all duration-150 ${
                          SOLID_CARD_THEMES.indigo.bg
                        } ${SOLID_CARD_THEMES.indigo.bgHover} ${
                          SOLID_CARD_THEMES.indigo.innerBorder
                        } ${
                          SOLID_CARD_THEMES.indigo.baseShadow
                        } hover:-translate-y-0.5 active:translate-y-1 cursor-pointer ${
                          layoutMode === 'list'
                            ? 'p-3.5 sm:p-4 flex items-center justify-between gap-4'
                            : 'p-3 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-5 min-h-[158px] sm:min-h-[212px]'
                        }`}
                      >
                        <div className="pointer-events-none absolute inset-x-3 sm:inset-x-4 top-1 h-[2px] rounded-full bg-white/30" />

                        <div
                          className={
                            layoutMode === 'list'
                              ? 'flex items-center gap-3 sm:gap-4'
                              : 'space-y-2.5 sm:space-y-4'
                          }
                        >
                          <div className="flex items-start justify-between gap-2">
                            <Card3DIcon
                              cardId="tambah_kartu"
                              icon="add"
                              color="indigo"
                              size={layoutMode === 'list' ? 'md' : 'responsive'}
                            />
                            {layoutMode === 'grid' && (
                              <span
                                className={`px-1.5 sm:px-2 py-0.5 rounded-md sm:rounded-lg font-mono text-[10px] sm:text-xs font-semibold text-white/90 tabular-nums ${SOLID_CARD_THEMES.indigo.badgeBg}`}
                              >
                                + BARU
                              </span>
                            )}
                          </div>
                          <div>
                            <h2 className="font-display text-sm sm:text-lg font-bold text-white truncate">
                              Tambah Kartu Baru
                            </h2>
                            <p className="text-[11px] sm:text-xs text-white/85 leading-snug sm:leading-relaxed mt-0.5 sm:mt-1 line-clamp-2">
                              Buat kartu penyimpanan khusus sesuai kebutuhan Anda.
                            </p>
                          </div>
                        </div>

                        <div
                          className={
                            layoutMode === 'list'
                              ? 'shrink-0'
                              : 'pt-2 sm:pt-3 border-t border-white/20 flex items-center justify-between'
                          }
                        >
                          <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-white text-slate-900 text-[11px] sm:text-xs font-bold shadow-[0_2px_0_rgba(0,0,0,0.2)]">
                            <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                            <span className="sm:hidden">Buat Kartu</span>
                            <span className="hidden sm:inline">Buat Kartu Kustom</span>
                          </span>
                        </div>
                      </button>
                    </div>
                  </section>
                </>
              ) : isRestoringCard ? (
                <div className="flex-1 flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
                  <p className="text-xs font-medium">Memuat kartu brankas...</p>
                </div>
              ) : !activeCard ? null : (
                <CardFolderWorkspace
                  activeCard={activeCard}
                  files={filteredFiles}
                  filesLoading={filesLoading}
                  passphrase={passphrase}
                  folderViewMode={folderViewMode}
                  onChangeFolderViewMode={setFolderViewMode}
                  categoryFilter={categoryFilter}
                  onChangeCategoryFilter={setCategoryFilter}
                  searchQuery={searchQuery}
                  onChangeSearchQuery={setSearchQuery}
                  downloadingId={downloadingId}
                  onBack={goBackFromCard}
                  onOpenQuickEntry={() => {
                    if (!passphrase) setPassModalOpen(true);
                    else setQuickEntryOpen(true);
                  }}
                  onOpenUpload={() => {
                    if (!passphrase) setPassModalOpen(true);
                    else setUploadOpen(true);
                  }}
                  onOpenDetails={(file) => setSelectedFile(file)}
                  onOpenTextViewer={(file) => void handleViewDecryptedText(file)}
                  onOpenMediaPreview={handleOpenMediaPreview}
                  onDownload={(file) => void handleDownloadFile(file)}
                  onDelete={(file) => setDeleteTarget(file)}
                  onLongPressFile={(file) => setLongPressTarget(file)}
                  isTextPreviewable={isTextPreviewable}
                  isMediaPreviewable={isMediaPreviewable}
                />
              )}
            </div>
          )}

          {section === 'members' && isOwner && (
            <OwnerAccessPanel
              ownerUid={userUid}
              members={members}
              invites={invites}
            />
          )}

          {section === 'admin_settings' && isOwner && (
            <AdminDisplaySettingsPanel
              adminUid={userUid}
              adminEmail={userEmail}
              currentSettings={appSettings}
            />
          )}

          {section === 'security' && (
            <div className="space-y-6 max-w-3xl">
              <div className="pb-5 border-b border-slate-200 dark:border-slate-800">
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  Kunci Brankas &amp; Integrasi Google Drive
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Kelola kata sandi enkripsi AES-256-GCM lokal dan status koneksi Google Drive Anda.
                </p>
              </div>

              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      Status Kunci Enkripsi Sesi
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      {passphrase
                        ? 'Brankas terbuka di memori sesi browser ini. Anda dapat mengunci kembali kapan saja.'
                        : 'Brankas terkunci. Buka kunci untuk mengunggah atau mendekripsi file.'}
                    </p>
                  </div>
                  {passphrase ? (
                    <button
                      type="button"
                      onClick={onLockVault}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                    >
                      Kunci Sekarang
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPassModalOpen(true)}
                      className="px-3.5 py-2 text-xs font-bold rounded-xl vault-btn-save cursor-pointer whitespace-nowrap"
                    >
                      Buka Brankas
                    </button>
                  )}
                </div>

                {vaultConfig && (
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                    <form onSubmit={handleUpdatePassphrase} className="space-y-3">
                      <h3 className="text-sm font-medium text-slate-900 dark:text-white">
                        Perbarui Kata Sandi Brankas (Untuk Unggahan Baru)
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="password"
                          value={newPass}
                          onChange={(e) => setNewPass(e.target.value)}
                          placeholder="Kata sandi baru (min. 8 karakter)"
                          className="px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <input
                          type="password"
                          value={confirmNewPass}
                          onChange={(e) => setConfirmNewPass(e.target.value)}
                          placeholder="Ulangi kata sandi baru"
                          className="px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="submit"
                          disabled={isChangingPass}
                          className="px-4 py-2 text-xs font-bold rounded-xl vault-btn-save cursor-pointer disabled:opacity-50"
                        >
                          {isChangingPass ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setForgotModalOpen(true)}
                          className="px-3.5 py-2 text-xs font-semibold rounded-xl vault-btn-secondary cursor-pointer"
                        >
                          Lupa Sandi? Kirim Email Ubah Sandi
                        </button>
                      </div>
                      {passChangeMsg && (
                        <p className="text-xs text-slate-700 dark:text-slate-300">{passChangeMsg}</p>
                      )}
                    </form>
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Koneksi Google Drive
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  File terenkripsi disimpan di folder khusus{' '}
                  <span className="font-mono text-slate-900 dark:text-slate-200">
                    BrankasDrive Vault
                  </span>{' '}
                  di Google Drive akun{' '}
                  <span className="font-mono text-slate-900 dark:text-slate-200">
                    {rememberedDriveEmail || userEmail}
                  </span>
                  .
                </p>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <span className="text-slate-600 dark:text-slate-400">
                    Status Koneksi Drive:{' '}
                    <strong
                      className={
                        accessToken || driveRemembered
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }
                    >
                      {accessToken
                        ? 'Terhubung & Aktif'
                        : driveRemembered
                        ? 'Terhubung & Diingat Akun'
                        : 'Belum Dihubungkan'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => void onRefreshDriveAuth()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {driveRemembered ? 'Perbarui Sesi Drive' : 'Hubungkan Google Drive'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ChatGPT-style Settings Popup */}
      <ChatGPTSettingsPopup
        open={settingsPopupOpen}
        userEmail={userEmail}
        userName={userName}
        isAdmin={isOwner}
        memberCount={members.length}
        activeMemberCount={activeMembersCount}
        layoutMode={layoutMode}
        themeMode={themeMode}
        passphraseUnlocked={Boolean(passphrase)}
        driveConnected={Boolean(accessToken || driveRemembered)}
        driveQuota={driveQuota}
        onChangeLayout={setLayoutMode}
        onChangeTheme={onChangeTheme}
        onOpenMembersPanel={() => openSection('members')}
        onOpenDisplaySettings={() => openSection('admin_settings')}
        onOpenSecurityPanel={() => openSection('security')}
        onOpenQrisSupport={() => setQrisModalOpen(true)}
        onToggleLockVault={() => {
          if (passphrase) onLockVault();
          else setPassModalOpen(true);
        }}
        onRefreshDrive={() => void onRefreshDriveAuth()}
        onLogout={onLogout}
        onClose={() => setSettingsPopupOpen(false)}
      />

      {/* Create / Edit Custom Card Modal */}
      <CreateCardModal
        open={createCardOpen}
        ownerUid={userUid}
        editingCard={editingCard}
        onClose={() => {
          setCreateCardOpen(false);
          setEditingCard(null);
        }}
      />

      {/* Quick Encrypted Entry Modal (URL / HTML / Catatan) */}
      <QuickVaultEntryModal
        open={quickEntryOpen}
        cardId={activeCard?.cardId || 'data_pribadi'}
        cardName={activeCard?.name || 'Data Pribadi'}
        defaultKind={
          activeCard?.cardId === 'url'
            ? 'url'
            : activeCard?.cardId === 'html'
            ? 'html'
            : 'note'
        }
        ownerUid={userUid}
        ownerEmail={userEmail}
        passphrase={passphrase}
        accessToken={accessToken}
        cachedFolderId={vaultConfig?.driveFolderId || ''}
        onFolderResolved={onFolderResolved}
        onRequestUnlock={() => {
          setQuickEntryOpen(false);
          setPassModalOpen(true);
        }}
        onRequestDriveAuth={onRefreshDriveAuth}
        driveError={externalError}
        onClearDriveError={onClearExternalError}
        onSaved={({ fileName, storageProvider }) => {
          setCategoryFilter('semua');
          setSearchQuery('');
          setStatusNotice({
            type: 'success',
            message:
              storageProvider === 'both'
                ? `"${fileName}" tersimpan terenkripsi di Brankas Cloud + Google Drive.`
                : `"${fileName}" tersimpan terenkripsi di Brankas Cloud.`,
          });
        }}
        onClose={() => setQuickEntryOpen(false)}
      />

      {/* File Upload Modal (backed by persistent background queue) */}
      <UploadPipelineModal
        open={uploadOpen}
        targetCardId={activeCard?.cardId || null}
        targetCardName={activeCard?.name}
        ownerEmail={userEmail}
        accessToken={accessToken}
        driveRemembered={driveRemembered}
        driveError={externalError}
        queue={uploadManager.queue}
        isProcessing={uploadManager.isProcessing}
        isConnectingDrive={uploadManager.isConnectingDrive}
        autoUpload={uploadManager.autoUpload}
        onChangeAutoUpload={uploadManager.setAutoUpload}
        globalError={uploadManager.globalError}
        selectableItems={uploadManager.selectableItems}
        selectedPendingItems={uploadManager.selectedPendingItems}
        allSelectableMarked={uploadManager.allSelectableMarked}
        summary={uploadManager.summary}
        onAddFiles={uploadManager.addFiles}
        onToggleSelectItem={uploadManager.toggleSelectItem}
        onToggleSelectAll={uploadManager.toggleSelectAll}
        onRemoveSelected={uploadManager.removeSelected}
        onClearFinished={uploadManager.clearFinished}
        onConnectDriveNow={uploadManager.connectDriveNow}
        onStartUpload={uploadManager.startUpload}
        onClose={() => setUploadOpen(false)}
      />

      {passModalOpen && (
        <VaultPassphraseModal
          existingConfig={vaultConfig}
          closable={true}
          onUnlocked={async (pass, canary) => {
            await onSetPassphrase(pass, canary);
            setPassModalOpen(false);
          }}
          onOpenForgotPassword={() => {
            setPassModalOpen(false);
            setForgotModalOpen(true);
          }}
          onCancel={() => setPassModalOpen(false)}
        />
      )}

      <ForgotPasswordModal
        open={forgotModalOpen}
        onClose={() => {
          setForgotModalOpen(false);
          onClearInitialForgot?.();
        }}
        defaultEmail={userEmail || loginEmail}
        signedInEmail={userEmail}
        initialStep={initialForgotOpen ? 'reset' : 'email'}
        onVerifyWithGoogle={isGuest ? onVerifyGoogleForReset : async () => true}
        onResetVaultPassphrase={async (newPassStr, canary) => {
          await onSetPassphrase(newPassStr, canary);
        }}
      />

      <RegisterPricingModal
        open={qrisModalOpen}
        onClose={() => {
          setQrisModalOpen(false);
          onDismissStartupQris?.();
        }}
        registeredEmail={userEmail}
      />

      {isGuest && loginModalOpen && onRequestGoogleSignIn && (
        <div
          data-guest-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-emerald-950/60 backdrop-blur-xs p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-login-modal-title"
          onClick={() => {
            if (!isSigningIn) setLoginModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-sm max-h-[90dvh] flex flex-col vault-popup-green rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b vault-popup-green-bar flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-800 shrink-0" />
                <h2
                  id="guest-login-modal-title"
                  className="font-display text-base font-bold text-slate-900 truncate"
                >
                  Masuk Akun BrankasDrive
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setLoginModalOpen(false)}
                disabled={isSigningIn}
                aria-label="Tutup dialog masuk akun"
                className="p-1.5 rounded-lg text-slate-700 hover:bg-white/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setLoginFeedback(null);
                setCopiedLoginDomain(false);
                if (loginPassword.length > 0 && loginPassword.length < 8) {
                  setLoginFeedback({
                    message: 'Kata sandi brankas minimal 8 karakter (atau kosongkan dulu).',
                  });
                  return;
                }
                const hint = loginEmail.trim() || undefined;
                const pass = loginPassword.length >= 8 ? loginPassword : undefined;
                void onRequestGoogleSignIn(hint, pass).then((res) => {
                  if (res.ok) {
                    setLoginModalOpen(false);
                  } else {
                    setLoginFeedback({
                      message:
                        res.errorMessage ||
                        'Login Google belum dapat diselesaikan di jendela ini. Silakan coba lagi.',
                      code: res.errorCode,
                      hostname: res.hostname,
                    });
                  }
                });
              }}
              className="p-4 space-y-3 overflow-y-auto flex-1"
            >
              <div>
                <label
                  htmlFor="guest-login-email"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Email Akun Google
                </label>
                <input
                  id="guest-login-email"
                  type="email"
                  value={loginEmail}
                  onChange={(e) => {
                    setLoginEmail(e.target.value);
                    setLoginFeedback(null);
                  }}
                  placeholder="nama@gmail.com"
                  autoComplete="email"
                  className="w-full px-3 py-2 text-sm bg-white border border-emerald-600/35 text-slate-900 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="guest-login-password"
                    className="block text-xs font-semibold text-slate-800"
                  >
                    Kata Sandi Brankas (opsional)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginModalOpen(false);
                      setForgotModalOpen(true);
                    }}
                    className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
                  >
                    Lupa Sandi?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="guest-login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      setLoginFeedback(null);
                    }}
                    placeholder="Kosongkan agar terbuka otomatis dengan akun"
                    autoComplete="current-password"
                    className="w-full px-3 py-2 pr-9 text-sm bg-white border border-emerald-600/35 text-slate-900 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((v) => !v)}
                    aria-label={showLoginPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {showLoginPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {loginFeedback && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2 leading-relaxed">
                  <p>{loginFeedback.message}</p>
                  {loginFeedback.code === 'auth/unauthorized-domain' && loginFeedback.hostname && (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white border border-amber-300">
                        <span className="font-mono text-[11px] text-slate-900 truncate">
                          {loginFeedback.hostname}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (loginFeedback.hostname && navigator.clipboard) {
                              void navigator.clipboard
                                .writeText(loginFeedback.hostname)
                                .then(() => setCopiedLoginDomain(true));
                            }
                          }}
                          className="text-[11px] font-bold text-emerald-800 hover:underline shrink-0 cursor-pointer"
                        >
                          {copiedLoginDomain ? 'Tersalin ✓' : 'Salin Domain'}
                        </button>
                      </div>
                      <p className="text-[11px] text-amber-900">
                        Proyek Firebase aktif aplikasi ini adalah{' '}
                        <strong className="font-mono">{ACTIVE_FIREBASE_PROJECT_ID}</strong>. Tambahkan domain di atas ke{' '}
                        <strong>Authentication → Settings → Authorized domains</strong> di proyek tersebut.
                      </p>
                      <a
                        href={`https://console.firebase.google.com/project/${ACTIVE_FIREBASE_PROJECT_ID}/authentication/settings?hl=id`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center w-full px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
                      >
                        Buka Pengaturan Domain Proyek ({ACTIVE_FIREBASE_PROJECT_ID})
                      </a>
                    </div>
                  )}
                  {typeof window !== 'undefined' &&
                    (() => {
                      try {
                        return window.self !== window.top;
                      } catch {
                        return true;
                      }
                    })() && (
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '#'}
                        target="_top"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center w-full px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-amber-400 text-amber-950 hover:bg-amber-100"
                      >
                        Buka di Tab Penuh Chrome
                      </a>
                    )}
                </div>
              )}

              <div className="w-full [&>.gsi-material-button]:w-full pt-1">
                <GoogleSignInButton
                  onClick={() => {
                    setLoginFeedback(null);
                    setCopiedLoginDomain(false);
                    if (loginPassword.length > 0 && loginPassword.length < 8) {
                      setLoginFeedback({
                        message:
                          'Kata sandi brankas minimal 8 karakter (atau kosongkan dulu).',
                      });
                      return;
                    }
                    const hint = loginEmail.trim() || undefined;
                    const pass = loginPassword.length >= 8 ? loginPassword : undefined;
                    void onRequestGoogleSignIn(hint, pass).then((res) => {
                      if (res.ok) {
                        setLoginModalOpen(false);
                      } else {
                        setLoginFeedback({
                          message:
                            res.errorMessage ||
                            'Login Google belum dapat diselesaikan di jendela ini. Silakan coba lagi.',
                          code: res.errorCode,
                          hostname: res.hostname,
                        });
                      }
                    });
                  }}
                  disabled={isSigningIn}
                  label={isSigningIn ? 'Menghubungkan...' : 'Masuk dengan Google'}
                />
              </div>

              <p className="text-[11px] text-slate-700 leading-relaxed">
                Akun anggota yang sudah diaktifkan admin atau akun admin dapat masuk langsung melalui Login Google tanpa pembayaran.
              </p>
            </form>
          </div>
        </div>
      )}

      <DecryptedContentModal
        data={decryptedViewer}
        onClose={() => setDecryptedViewer(null)}
        onDownloadRaw={(file) => void handleDownloadFile(file)}
      />

      <MediaPreviewModal
        file={mediaPreviewTarget}
        mediaList={(activeCard ? filteredFiles : files).filter((f) => isMediaPreviewable(f))}
        passphrase={passphrase}
        decryptAndVerifyBytes={decryptAndVerifyBytes}
        onSelectFile={(next) => setMediaPreviewTarget(next)}
        onDownload={(file) => void handleDownloadFile(file)}
        onOpenDetails={(file) => setSelectedFile(file)}
        onRequestDelete={(file) => setDeleteTarget(file)}
        onClose={() => setMediaPreviewTarget(null)}
      />

      {globalSearchOpen && (
        <div
          className="fixed inset-0 z-40 flex items-start justify-center bg-emerald-950/60 backdrop-blur-xs p-3 pt-[max(1rem,env(safe-area-inset-top))] sm:p-6 sm:pt-20"
          role="dialog"
          aria-modal="true"
          aria-labelledby="global-search-title"
          onClick={() => setGlobalSearchOpen(false)}
        >
          <div
            className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-xl max-h-[82dvh] flex flex-col overflow-hidden vault-popup-green rounded-2xl shadow-2xl border-2 border-emerald-500/60"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b vault-popup-green-bar flex items-center gap-2.5 shrink-0">
              <Search className="w-4 h-4 text-emerald-800 shrink-0" />
              <h2
                id="global-search-title"
                className="sr-only"
              >
                Cari Semua File
              </h2>
              <input
                type="text"
                autoFocus
                value={globalSearchQuery}
                onChange={(e) => setGlobalSearchQuery(e.target.value)}
                placeholder="Cari di semua folder (misal: APK, KTP, ZIP, PDF)..."
                className="flex-1 min-w-0 bg-white/95 border border-emerald-600/40 rounded-xl px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              {globalSearchQuery && (
                <button
                  type="button"
                  onClick={() => setGlobalSearchQuery('')}
                  aria-label="Hapus kata pencarian"
                  className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-white/70 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setGlobalSearchOpen(false)}
                aria-label="Tutup pencarian"
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-800 hover:bg-white/70 cursor-pointer shrink-0"
              >
                Tutup
              </button>
            </div>

            <div className="p-3 sm:p-4 overflow-y-auto flex-1 space-y-2.5">
              {!globalSearchQuery.trim() ? (
                <div className="py-10 px-4 text-center space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-white/85 border border-emerald-600/35 flex items-center justify-center text-emerald-700 mx-auto">
                    <Search className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    Cari File di Semua Folder
                  </p>
                  <p className="text-xs text-slate-700 max-w-xs mx-auto leading-relaxed">
                    Ketik nama atau jenis file seperti <span className="font-semibold">APK</span>,{' '}
                    <span className="font-semibold">KTP</span>, atau{' '}
                    <span className="font-semibold">ZIP</span> untuk menampilkan semua file yang cocok dari seluruh kartu ({files.length} item tersimpan).
                  </p>
                </div>
              ) : filesLoading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3].map((row) => (
                    <div key={row} className="h-16 rounded-xl bg-white/65 animate-pulse" />
                  ))}
                </div>
              ) : globalSearchResults.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-1.5">
                  <p className="text-sm font-semibold text-slate-900">
                    Tidak ada file &ldquo;{globalSearchQuery.trim()}&rdquo;
                  </p>
                  <p className="text-xs text-slate-700">
                    Coba kata kunci lain atau periksa ejaan nama file.
                  </p>
                </div>
              ) : (
                <>
                  <p className="text-[11px] font-semibold text-emerald-950/80 px-1">
                    Ditemukan {globalSearchResults.length} file dari semua folder
                  </p>
                  <div className="space-y-2">
                    {globalSearchResults.map(({ file, resolvedCardId, cardLabel }) => {
                      const isBusy = downloadingId === file.fileId;
                      const isMedia = isMediaPreviewable(file);
                      const isText = isTextPreviewable(file);
                      const openFromSearch = () => {
                        if (isText) {
                          void handleViewDecryptedText(file);
                        } else if (isMedia) {
                          handleOpenMediaPreview(file);
                        } else {
                          setSelectedFile(file);
                        }
                      };
                      return (
                        <div
                          key={file.fileId}
                          className="p-3 rounded-xl bg-white/95 border border-emerald-600/30 shadow-xs space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={openFromSearch}
                                aria-label={`Buka ${file.originalName}`}
                                className="shrink-0 cursor-pointer"
                              >
                                <VaultFileThumbnail
                                  file={file}
                                  passphrase={passphrase}
                                  variant="compact"
                                />
                              </button>
                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={openFromSearch}
                                  className="text-sm font-semibold text-slate-900 hover:text-emerald-700 text-left break-words line-clamp-2 cursor-pointer"
                                >
                                  {file.originalName}
                                </button>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  {formatTimestampID(file.createdAt)} ·{' '}
                                  <span className="font-mono tabular-nums">
                                    {formatBytes(file.originalSize)}
                                  </span>
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => openCardFromSearch(resolvedCardId)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline truncate cursor-pointer min-w-0"
                            >
                              <FolderLock className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{cardLabel}</span>
                              <ChevronRight className="w-3 h-3 shrink-0" />
                            </button>

                            <div className="inline-flex items-center gap-1 shrink-0">
                              {(isText || isMedia) && (
                                <button
                                  type="button"
                                  onClick={openFromSearch}
                                  disabled={isBusy}
                                  title="Dekripsi dan lihat isi"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Buka</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDownloadFile(file)}
                                disabled={isBusy}
                                title="Unduh file asli"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer disabled:opacity-50"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>{isBusy ? 'Proses...' : 'Unduh'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedFile(file)}
                                aria-label={`Detail ${file.originalName}`}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                              >
                                <Info className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(file)}
                                aria-label={`Hapus ${file.originalName}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <FileDetailsDrawer
        file={selectedFile}
        customCards={customCards}
        onClose={() => setSelectedFile(null)}
        onDownload={(file) => void handleDownloadFile(file)}
        onRequestDelete={(file) => setDeleteTarget(file)}
      />

      <FileLongPressModal
        file={longPressTarget}
        busyAction={longPressAction}
        onDownload={(file) => void handleDownloadFile(file)}
        onCopy={(file) => void handleCopyFile(file)}
        onShare={(file) => void handleShareFile(file)}
        onDelete={(file) => setDeleteTarget(file)}
        onClose={() => {
          if (!longPressAction) setLongPressTarget(null);
        }}
      />

      <ConfirmActionModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.storageProvider === 'firestore' ||
          deleteTarget?.driveFileId === 'firestore_inline'
            ? 'Hapus Data dari Brankas Cloud?'
            : 'Hapus File dari Google Drive?'
        }
        description={
          deleteTarget
            ? deleteTarget.storageProvider === 'firestore' ||
              deleteTarget.driveFileId === 'firestore_inline'
              ? `Item "${deleteTarget.originalName}" akan dihapus permanen dari Brankas Cloud. Tindakan ini tidak dapat dibatalkan.`
              : `File "${deleteTarget.originalName}" (${deleteTarget.driveFileName}) akan dihapus permanen dari Google Drive dan indeks BrankasDrive. Tindakan ini tidak dapat dibatalkan.`
            : ''
        }
        confirmLabel="Hapus Permanen"
        isBusy={isDeleting}
        onConfirm={() => void handleConfirmDeleteFile()}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmActionModal
        open={Boolean(deleteCardTarget)}
        title="Hapus Kartu Brankas?"
        description={
          deleteCardTarget
            ? `Kartu "${deleteCardTarget.name}" akan dihapus dari menu. File yang sudah tersimpan di Google Drive tidak akan terhapus dan tetap dapat ditemukan di pencarian semua file.`
            : ''
        }
        confirmLabel="Hapus Kartu"
        isBusy={isDeletingCard}
        onConfirm={() => void handleConfirmDeleteCard()}
        onCancel={() => setDeleteCardTarget(null)}
      />

      {/* Floating Bottom Auto-Dismiss Notifications (5s, compact small text) */}
      {((!isFeatureLocked && externalError) || statusNotice) && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed inset-x-2.5 sm:inset-x-auto sm:right-4 sm:w-full sm:max-w-sm z-50 flex flex-col gap-1.5 pointer-events-none ${
            !isOnline || offlineQueueCount > 0
              ? 'bottom-[max(3.5rem,calc(env(safe-area-inset-bottom)+2.75rem))] sm:bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
              : 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
          }`}
        >
          {!isFeatureLocked && externalError && (
            <div className="pointer-events-auto px-3 py-2 rounded-xl border bg-amber-50/95 dark:bg-amber-950/95 border-amber-300/80 dark:border-amber-500/40 text-amber-950 dark:text-amber-100 shadow-lg backdrop-blur-md flex items-start justify-between gap-2.5 text-[11px] leading-snug">
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                <span className="break-words">{externalError}</span>
              </div>
              <button
                type="button"
                onClick={() => onClearExternalError?.()}
                aria-label="Tutup peringatan"
                className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {statusNotice && (
            <div
              className={`pointer-events-auto px-3 py-2 rounded-xl border shadow-lg backdrop-blur-md flex items-start justify-between gap-2.5 text-[11px] leading-snug ${
                statusNotice.type === 'success'
                  ? 'bg-emerald-50/95 dark:bg-emerald-950/95 border-emerald-300/80 dark:border-emerald-500/45 text-emerald-950 dark:text-emerald-100'
                  : 'bg-red-50/95 dark:bg-red-950/95 border-red-300/80 dark:border-red-500/45 text-red-950 dark:text-red-100'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                {statusNotice.type === 'success' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
                )}
                <span className="break-words">{statusNotice.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                aria-label="Tutup notifikasi"
                className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      <OfflineIndicator
        queuedCount={offlineQueueCount}
        isSyncing={isSyncingOffline}
        onSyncNow={() => void syncOfflineQueue(true)}
      />
    </div>
  );
};
