import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  type ConfirmationResult,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

// Phone OTP session token held strictly in JS memory (never localStorage)
let inMemorySessionToken: string | null = null;

export function setPhoneSessionToken(token: string | null): void {
  inMemorySessionToken = token;
}

export function getPhoneSessionToken(): string | null {
  return inMemorySessionToken;
}

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);

export async function logOut(): Promise<void> {
  inMemorySessionToken = null;
  if (auth.currentUser) {
    await signOut(auth);
  }
}

export async function getActiveAuthToken(): Promise<string | null> {
  if (inMemorySessionToken) {
    return inMemorySessionToken;
  }
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await getActiveAuthToken();
  if (!token) {
    throw new Error('Silakan masuk terlebih dahulu.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

let activeRecaptcha: RecaptchaVerifier | null = null;

export function clearRecaptcha(): void {
  if (activeRecaptcha) {
    try {
      activeRecaptcha.clear();
    } catch {
      // ignore cleanup errors
    }
    activeRecaptcha = null;
  }
}

export async function startFirebasePhoneOtp(
  phoneNumber: string,
  containerId: string,
): Promise<ConfirmationResult> {
  clearRecaptcha();
  activeRecaptcha = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
  });
  return signInWithPhoneNumber(auth, phoneNumber, activeRecaptcha);
}
