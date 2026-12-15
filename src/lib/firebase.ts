import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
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

// Primary Firebase App (Firestore + Auth + Google Drive OAuth)
const app = initializeApp(firebaseConfig);
export const ACTIVE_FIREBASE_PROJECT_ID = firebaseConfig.projectId;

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

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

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
    if (isSigningIn || activeSignInPromise || activeDriveAuthPromise) {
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
  const provider = createGoogleDriveProvider(loginHint);

  activeSignInPromise = signInWithPopup(auth, provider)
    .then((result) => {
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
      }
      return {
        user: result.user,
        accessToken: cachedAccessToken,
      };
    })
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

  const expectedEmail = (loginHint || auth.currentUser?.email || '').trim().toLowerCase();
  const provider = createGoogleDriveProvider(expectedEmail || undefined);
  isSigningIn = true;

  activeDriveAuthPromise = (async () => {
    try {
      let driveResult;
      if (auth.currentUser) {
        try {
          driveResult = await reauthenticateWithPopup(auth.currentUser, provider);
        } catch (reauthErr: unknown) {
          const reauthCode = (reauthErr as { code?: string })?.code;
          if (
            reauthCode === 'auth/internal-error' ||
            reauthCode === 'auth/operation-not-supported-in-this-environment' ||
            reauthCode === 'auth/credential-already-in-use'
          ) {
            driveResult = await signInWithPopup(auth, provider);
          } else {
            throw reauthErr;
          }
        }
      } else {
        driveResult = await signInWithPopup(auth, provider);
      }

      const signedEmail = (driveResult.user?.email || '').trim().toLowerCase();
      if (expectedEmail && signedEmail && signedEmail !== expectedEmail) {
        throw new Error(
          `Akun Google yang dipilih (${signedEmail}) berbeda dengan akun login (${expectedEmail}). Pilih akun ${expectedEmail}.`
        );
      }

      const credential = GoogleAuthProvider.credentialFromResult(driveResult);
      if (!credential?.accessToken) {
        throw new Error(
          'Token akses Google Drive tidak diterima dari Google. Pastikan izin Google Drive dicentang saat masuk.'
        );
      }
      cachedAccessToken = credential.accessToken;
      return cachedAccessToken;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        throw new Error(
          'Jendela izin Google Drive ditutup sebelum selesai. Jika memakai browser dalam aplikasi (Custom Tab), buka di Chrome penuh lalu coba lagi.'
        );
      }
      if (code === 'auth/popup-blocked') {
        throw new Error(
          'Popup izin Google Drive diblokir browser. Izinkan popup di Chrome atau buka aplikasi di tab penuh Chrome, lalu klik Hubungkan Google Drive lagi.'
        );
      }
      if (code === 'auth/user-mismatch') {
        throw new Error(
          `Akun Google yang dipilih berbeda. Pilih akun ${expectedEmail || 'akun login Anda'} agar file masuk ke Google Drive akun Anda.`
        );
      }
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location?.hostname : '';
        throw new Error(
          `Domain${host ? ` "${host}"` : ''} belum didaftarkan di Authorized Domains proyek Firebase (${ACTIVE_FIREBASE_PROJECT_ID}).`
        );
      }
      if (code === 'auth/network-request-failed') {
        throw new Error('Koneksi internet terganggu saat menghubungi Google Drive. Periksa jaringan lalu coba lagi.');
      }
      if (err instanceof Error && !err.message.includes('Firebase:')) {
        throw err;
      }
      throw new Error(
        'Gagal menghubungkan izin Google Drive di jendela ini. Jika popup putih/macet di browser dalam aplikasi, pilih menu titik tiga → "Buka di Chrome" lalu unggah ulang.'
      );
    } finally {
      isSigningIn = false;
      activeDriveAuthPromise = null;
    }
  })();

  return activeDriveAuthPromise;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export interface GoogleSignInResult {
  ok: boolean;
  errorCode?: string;
  errorMessage?: string;
  hostname?: string;
}

export function getGoogleSignInErrorInfo(err: unknown): {
  code?: string;
  message: string;
  hostname?: string;
} {
  const code = (err as { code?: string })?.code;
  const hostname =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : undefined;

  if (code === 'auth/popup-closed-by-user') {
    return {
      code,
      hostname,
      message:
        'Jendela login Google ditutup sebelum selesai. Klik tombol Masuk dengan Google lagi untuk melanjutkan.',
    };
  }
  if (code === 'auth/cancelled-popup-request') {
    return {
      code,
      hostname,
      message:
        'Permintaan login sebelumnya dibatalkan karena klik ganda. Klik 1 kali saja tombol Masuk dengan Google.',
    };
  }
  if (code === 'auth/popup-blocked') {
    return {
      code,
      hostname,
      message:
        'Browser memblokir popup login Google. Izinkan popup di Chrome atau buka aplikasi di tab penuh lalu coba lagi.',
    };
  }
  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      hostname,
      message: hostname
        ? `Domain "${hostname}" belum terdaftar di Authorized Domains proyek Firebase aktif (${ACTIVE_FIREBASE_PROJECT_ID}), bukan brangkas-pribadi-pro.`
        : `Domain ini belum terdaftar di Authorized Domains proyek Firebase aktif (${ACTIVE_FIREBASE_PROJECT_ID}).`,
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      code,
      hostname,
      message: 'Koneksi internet terganggu atau diblokir. Periksa jaringan Anda lalu coba lagi.',
    };
  }
  if (code === 'auth/operation-not-allowed') {
    return {
      code,
      hostname,
      message: 'Metode Login Google belum diaktifkan pada proyek Firebase Authentication ini.',
    };
  }
  if (err instanceof Error && err.message && !err.message.includes('Firebase:')) {
    return {
      code,
      hostname,
      message: err.message,
    };
  }
  return {
    code,
    hostname,
    message:
      'Browser atau frame halaman membatasi popup login Google. Jika dibuka di dalam frame, buka langsung di tab penuh lalu coba lagi.',
  };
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
      : `https://${firebaseConfig.authDomain}`;

  const continueUrl = `${origin}/?resetVault=1&email=${encodeURIComponent(normalized)}`;

  try {
    try {
      await sendPasswordResetEmail(auth, normalized, {
        url: continueUrl,
        handleCodeInApp: false,
      });
    } catch (continueErr: unknown) {
      const continueCode = (continueErr as { code?: string })?.code;
      if (
        continueCode === 'auth/unauthorized-continue-uri' ||
        continueCode === 'auth/invalid-continue-uri'
      ) {
        await sendPasswordResetEmail(auth, normalized);
      } else {
        throw continueErr;
      }
    }

    return {
      status: 'sent',
      message: `Permintaan ubah kata sandi telah diproses untuk ${normalized}. Jika akun memakai sandi email, periksa Kotak Masuk/Spam Gmail. Atau klik tombol Verifikasi Akun Google di bawah untuk langsung mengganti Kata Sandi Brankas.`,
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/invalid-email') {
      throw new Error('Format alamat email tidak valid.');
    }
    if (code === 'auth/too-many-requests') {
      throw new Error(
        'Terlalu banyak permintaan ubah sandi. Silakan tunggu beberapa menit sebelum mencoba lagi.'
      );
    }
    if (
      code === 'auth/operation-not-allowed' ||
      code === 'auth/user-not-found' ||
      code === 'auth/unauthorized-continue-uri' ||
      code === 'auth/invalid-continue-uri'
    ) {
      return {
        status: 'google_only',
        message: `Akun ${normalized} terhubung melalui Login Google. Klik tombol verifikasi Google di bawah untuk membuktikan kepemilikan email ${normalized} dan langsung mengatur Kata Sandi Brankas baru.`,
      };
    }
    throw new Error(
      'Tidak dapat mengirim email reset saat ini. Silakan klik verifikasi akun Google di bawah untuk langsung mengganti Kata Sandi Brankas.'
    );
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
