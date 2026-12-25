import crypto from 'node:crypto';
import { adminAuth } from './firebase-admin.ts';

const fallbackSecret = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env['SESSION_SECRET']?.trim();
  return configured || fallbackSecret;
}

export interface VerifiedPrincipal {
  uid: string;
  email: string | null;
  phoneNumber: string | null;
  displayName: string;
  avatarUrl: string | null;
  authProvider: 'google' | 'phone';
}

interface PhoneSessionPayload {
  typ: 'phone';
  uid: string;
  phoneNumber: string;
  displayName: string;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const padLen = (4 - (input.length % 4)) % 4;
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(normalized, 'base64').toString('utf8');
}

export function issuePhoneSessionToken(params: {
  uid: string;
  phoneNumber: string;
  displayName: string;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: PhoneSessionPayload = {
    typ: 'phone',
    uid: params.uid,
    phoneNumber: params.phoneNumber,
    displayName: params.displayName,
    iat: nowSec,
    exp: nowSec + 60 * 60 * 24 * 7, // 7 days
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest();
  return `${data}.${base64UrlEncode(sig)}`;
}

function verifyPhoneSessionToken(token: string): VerifiedPrincipal | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const data = `${header}.${body}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', getSessionSecret()).update(data).digest(),
  );
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(body)) as Partial<PhoneSessionPayload>;
    if (
      payload.typ !== 'phone' ||
      typeof payload.uid !== 'string' ||
      typeof payload.phoneNumber !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }
    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      uid: payload.uid,
      email: null,
      phoneNumber: payload.phoneNumber,
      displayName: payload.displayName?.trim() || payload.phoneNumber,
      avatarUrl: null,
      authProvider: 'phone',
    };
  } catch {
    return null;
  }
}

export interface AdminSessionPrincipal {
  typ: 'admin';
  username: string;
  source: 'env' | 'db';
}

interface AdminSessionPayload {
  typ: 'admin';
  username: string;
  source: 'env' | 'db';
  iat: number;
  exp: number;
}

export function issueAdminSessionToken(params: {
  username: string;
  source: 'env' | 'db';
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: AdminSessionPayload = {
    typ: 'admin',
    username: params.username,
    source: params.source,
    iat: nowSec,
    exp: nowSec + 60 * 60 * 12, // 12 hours
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest();
  return `${data}.${base64UrlEncode(sig)}`;
}

export function verifyAdminSessionToken(token: string): AdminSessionPrincipal | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const data = `${header}.${body}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', getSessionSecret()).update(data).digest(),
  );
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(body)) as Partial<AdminSessionPayload>;
    if (
      payload.typ !== 'admin' ||
      typeof payload.username !== 'string' ||
      (payload.source !== 'env' && payload.source !== 'db') ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }
    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      typ: 'admin',
      username: payload.username,
      source: payload.source,
    };
  } catch {
    return null;
  }
}

export async function verifyAuthToken(token: string): Promise<VerifiedPrincipal | null> {
  if (!token) return null;

  // Check HMAC phone session token first (fast, local)
  const phonePrincipal = verifyPhoneSessionToken(token);
  if (phonePrincipal) {
    return phonePrincipal;
  }

  // Otherwise verify Firebase ID token (Google Sign-In or Firebase Phone Auth)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const isPhone =
      decoded.firebase?.sign_in_provider === 'phone' ||
      (!decoded.email && Boolean(decoded.phone_number));
    const fallbackName =
      decoded.name ||
      (decoded.email ? decoded.email.split('@')[0] : decoded.phone_number) ||
      'Pengguna';
    return {
      uid: decoded.uid,
      email: decoded.email ?? null,
      phoneNumber: decoded.phone_number ?? null,
      displayName: fallbackName,
      avatarUrl: decoded.picture ?? null,
      authProvider: isPhone ? 'phone' : 'google',
    };
  } catch {
    return null;
  }
}
