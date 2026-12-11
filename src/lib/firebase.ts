import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

// Primary Firebase App (Firestore + Auth for app database)
const app = initializeApp(firebaseConfig);

function createOfflineReadyFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createOfflineReadyFirestore();
export const auth = getAuth(app);
auth.languageCode = 'id';

// Dedicated Google Drive OAuth App provisioned via set_up_oauth (Drive API + drive.file scope)
const DRIVE_OAUTH_CONFIG = {
  projectId: 'gen-lang-client-0307442731',
  appId: '1:55165992922:web:23a70601fa5f853dab4ae3',
  apiKey: atob('QUl6YVN5QXF4WjhYa3BkR191SDlUTlRpd0toZkstejVvdFVXWUtr'),
  authDomain: 'gen-lang-client-0307442731.firebaseapp.com',
  storageBucket: 'gen-lang-client-0307442731.firebasestorage.app',
  messagingSenderId: '55165992922',
};

const driveApp =
  getApps().find((existing) => existing.name === 'driveOAuthApp') ??
  initializeApp(DRIVE_OAUTH_CONFIG, 'driveOAuthApp');
const driveAuth = getAuth(driveApp);

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

function createBasicGoogleProvider(loginHint?: string) {
  const provider = new GoogleAuthProvider();
  if (loginHint) {
    provider.setCustomParameters({
      login_hint: loginHint,
    });
  } else {
    provider.setCustomParameters({
      prompt: 'select_account',
    });
  }
  return provider;
}

function createGoogleDriveProvider(loginHint?: string) {
  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }
  if (loginHint) {
    provider.setCustomParameters({
      login_hint: loginHint,
      include_granted_scopes: 'true',
    });
  } else {
    provider.setCustomParameters({
      prompt: 'select_account',
      include_granted_scopes: 'true',
    });
  }
  return provider;
}

// Strict in-memory token cache (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let activeSignInPromise: Promise<{ user: User; accessToken: string | null }> | null = null;
let activeDriveAuthPromise: Promise<string> | null = null;

export function getCachedAccessToken(): string | null {
  return cachedAccessToken;
}

export function initAuth(
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    // Prevent onAuthStateChanged from resetting/closing the login flow while signInWithPopup is active
    if (isSigningIn || activeSignInPromise) {
      return;
    }

    if (user) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function googleSignIn(
  loginHint?: string
): Promise<{ user: User; accessToken: string | null }> {
  // Ensure only 1 signInWithPopup runs at a time per user click
  if (activeSignInPromise) {
    return activeSignInPromise;
  }

  isSigningIn = true;
  const provider = createBasicGoogleProvider(loginHint);

  activeSignInPromise = signInWithPopup(auth, provider)
    .then((result) => ({
      user: result.user,
      accessToken: cachedAccessToken,
    }))
    .finally(() => {
      isSigningIn = false;
      activeSignInPromise = null;
    });

  return activeSignInPromise;
}

export async function refreshDriveToken(loginHint?: string): Promise<string> {
  if (activeDriveAuthPromise) {
    return activeDriveAuthPromise;
  }

  const provider = createGoogleDriveProvider(loginHint);
  activeDriveAuthPromise = (async () => {
    try {
      const driveResult = await signInWithPopup(driveAuth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(driveResult);
      if (!credential?.accessToken) {
        throw new Error('Token akses Google Drive tidak diterima dari Google.');
      }
      cachedAccessToken = credential.accessToken;
      return cachedAccessToken;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        throw new Error('Otorisasi Google Drive dibatalkan sebelum selesai.');
      }
      if (code === 'auth/popup-blocked') {
        throw new Error(
          'Popup izin Google Drive diblokir browser. Klik ikon popup terblokir di bilah alamat kanan atas, pilih Izinkan popup, lalu klik Hubungkan Drive lagi.'
        );
      }
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        throw new Error(
          `Domain "${host}" belum diizinkan pada proyek OAuth Drive. Tambahkan di Firebase Console -> Authentication -> Authorized domains.`
        );
      }
      throw err instanceof Error
        ? err
        : new Error('Gagal menghubungkan izin Google Drive.');
    } finally {
      activeDriveAuthPromise = null;
    }
  })();

  return activeDriveAuthPromise;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  await Promise.allSettled([auth.signOut(), driveAuth.signOut()]);
}

export async function requestPasswordResetEmail(email: string): Promise<{
  status: 'sent' | 'google_only';
  message: string;
}> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) {
    throw new Error('Masukkan alamat email yang valid.');
  }

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://kangbas.my.id';

  const continueUrl = `${origin}/?resetVault=1&email=${encodeURIComponent(normalized)}`;

  try {
    await sendPasswordResetEmail(auth, normalized, {
      url: continueUrl,
      handleCodeInApp: false,
    });
    return {
      status: 'sent',
      message: `Pesan email untuk ubah kata sandi telah dikirim ke ${normalized}. Silakan buka Kotak Masuk atau folder Spam Gmail Anda lalu klik tautan di dalamnya.`,
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/invalid-email') {
      throw new Error('Format alamat email tidak valid.');
    }
    if (code === 'auth/too-many-requests') {
      throw new Error('Terlalu banyak permintaan ubah sandi. Silakan tunggu beberapa menit sebelum mencoba lagi.');
    }
    if (code === 'auth/operation-not-allowed' || code === 'auth/user-not-found') {
      return {
        status: 'google_only',
        message: `Akun ${normalized} terhubung melalui Login Google. Klik tombol verifikasi Google di bawah untuk membuktikan kepemilikan email ${normalized} dan langsung mengatur Kata Sandi Brankas baru.`,
      };
    }
    throw err instanceof Error
      ? err
      : new Error('Gagal mengirim permintaan ubah kata sandi ke email.');
  }
}

// Connection validation required by firebase-integration-rpc
export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
