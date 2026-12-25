export type AdminUserRole = 'user' | 'moderator' | 'admin';
export type AdminUserFilter = 'all' | 'online' | 'offline' | 'admin' | 'suspended';

export interface AdminUserDTO {
  id: number;
  uid: string;
  displayName: string;
  username: string | null;
  email: string | null;
  phoneNumber: string | null;
  about: string;
  avatarUrl: string | null;
  authProvider: string;
  role: AdminUserRole;
  isVerified: boolean;
  isSuspended: boolean;
  isOnline: boolean;
  roomCount: number;
  messageCount: number;
  createdAt: string;
  lastSeenAt: string;
}

export interface AdminOverviewStats {
  totalUsers: number;
  onlineUsers: number;
  adminUsers: number;
  suspendedUsers: number;
  totalRooms: number;
  totalMessages: number;
}

export interface AdminStatusDTO {
  configured: boolean;
  source: 'env' | 'db' | 'none';
  usernameHint: string | null;
}

export interface AdminUserDetailDTO {
  user: AdminUserDTO;
  rooms: Array<{
    id: number;
    name: string;
    isDirect: boolean;
    role: string;
    joinedAt: string;
  }>;
  sessions: Array<{
    id: number;
    deviceLabel: string;
    lastActiveAt: string;
    revokedAt: string | null;
  }>;
  location: {
    lat: number;
    lng: number;
    label: string;
    isSharing: boolean;
    updatedAt: string;
  } | null;
}

export function isValidUserRole(value: unknown): value is AdminUserRole {
  return value === 'user' || value === 'moderator' || value === 'admin';
}

export function sanitizeAvatarUrl(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false, error: 'URL foto profil tidak valid.' };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'URL foto profil harus diawali http:// atau https://.' };
    }
    if (trimmed.length > 1000) {
      return { ok: false, error: 'URL foto profil terlalu panjang.' };
    }
    return { ok: true, value: trimmed };
  } catch {
    return { ok: false, error: 'Format URL foto profil tidak valid.' };
  }
}

export function filterAdminUsers(
  users: AdminUserDTO[],
  query: string,
  filter: AdminUserFilter,
): AdminUserDTO[] {
  const q = query.trim().toLowerCase();
  const cleanIdQuery = q.startsWith('#') ? q.slice(1) : q;

  return users.filter((u) => {
    if (filter === 'online' && !u.isOnline) return false;
    if (filter === 'offline' && u.isOnline) return false;
    if (filter === 'admin' && u.role !== 'admin' && u.role !== 'moderator') return false;
    if (filter === 'suspended' && !u.isSuspended) return false;

    if (!q) return true;
    const idMatch = String(u.id) === cleanIdQuery || String(u.id).includes(cleanIdQuery);
    const haystack = [
      u.displayName,
      u.username || '',
      u.email || '',
      u.phoneNumber || '',
      u.about || '',
      u.uid || '',
      u.role,
    ]
      .join(' ')
      .toLowerCase();
    return idMatch || haystack.includes(q);
  });
}

export function formatAdminLastSeen(
  isoDate: string,
  isOnline: boolean,
  lang: 'id' | 'en',
  nowMs: number = Date.now(),
): string {
  if (isOnline) {
    return lang === 'en' ? 'Online now' : 'Online sekarang';
  }
  const timeMs = new Date(isoDate).getTime();
  if (!Number.isFinite(timeMs)) return lang === 'en' ? 'Unknown' : 'Tidak diketahui';
  const diffSec = Math.max(0, Math.floor((nowMs - timeMs) / 1000));
  if (diffSec < 60) {
    return lang === 'en' ? 'Just now' : 'Baru saja';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return lang === 'en' ? `${diffMin}m ago` : `${diffMin} mnt lalu`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return lang === 'en' ? `${diffHr}h ago` : `${diffHr} jam lalu`;
  }
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) {
    return lang === 'en' ? `${diffDay}d ago` : `${diffDay} hari lalu`;
  }
  return new Date(timeMs).toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export interface ValidatedAdminUserPatch {
  displayName?: string;
  username?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  about?: string;
  avatarUrl?: string | null;
  role?: AdminUserRole;
  isVerified?: boolean;
  isSuspended?: boolean;
}

export function validateAdminUserPatch(
  raw: Record<string, unknown>,
): { ok: true; data: ValidatedAdminUserPatch } | { ok: false; error: string } {
  const data: ValidatedAdminUserPatch = {};

  if ('displayName' in raw) {
    if (typeof raw['displayName'] !== 'string') {
      return { ok: false, error: 'Nama tampilan tidak valid.' };
    }
    const name = raw['displayName'].trim().slice(0, 80);
    if (name.length < 1) {
      return { ok: false, error: 'Nama tampilan tidak boleh kosong.' };
    }
    data.displayName = name;
  }

  if ('username' in raw) {
    const v = raw['username'];
    if (v === null || v === '') {
      data.username = null;
    } else if (typeof v === 'string') {
      const cleaned = v.trim().replace(/^@+/, '').slice(0, 40);
      if (cleaned && !/^[a-zA-Z0-9._-]+$/.test(cleaned)) {
        return { ok: false, error: 'Username hanya boleh berisi huruf, angka, titik, garis bawah, atau strip.' };
      }
      data.username = cleaned || null;
    } else {
      return { ok: false, error: 'Username tidak valid.' };
    }
  }

  if ('email' in raw) {
    const v = raw['email'];
    if (v === null || v === '') {
      data.email = null;
    } else if (typeof v === 'string') {
      const cleaned = v.trim().slice(0, 120);
      if (cleaned && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
        return { ok: false, error: 'Format email tidak valid.' };
      }
      data.email = cleaned || null;
    } else {
      return { ok: false, error: 'Email tidak valid.' };
    }
  }

  if ('phoneNumber' in raw) {
    const v = raw['phoneNumber'];
    if (v === null || v === '') {
      data.phoneNumber = null;
    } else if (typeof v === 'string') {
      const cleaned = v.trim().slice(0, 24);
      if (cleaned && !/^[+\d][\d\s-]{5,22}$/.test(cleaned)) {
        return { ok: false, error: 'Format nomor telepon tidak valid.' };
      }
      data.phoneNumber = cleaned || null;
    } else {
      return { ok: false, error: 'Nomor telepon tidak valid.' };
    }
  }

  if ('about' in raw) {
    if (typeof raw['about'] !== 'string') {
      return { ok: false, error: 'Teks info/bio tidak valid.' };
    }
    data.about = raw['about'].trim().slice(0, 240);
  }

  if ('avatarUrl' in raw) {
    const checked = sanitizeAvatarUrl(raw['avatarUrl']);
    if (!checked.ok) return checked;
    data.avatarUrl = checked.value;
  }

  if ('role' in raw) {
    if (!isValidUserRole(raw['role'])) {
      return { ok: false, error: 'Peran pengguna harus user, moderator, atau admin.' };
    }
    data.role = raw['role'];
  }

  if ('isVerified' in raw) {
    if (typeof raw['isVerified'] !== 'boolean') {
      return { ok: false, error: 'Status verifikasi tidak valid.' };
    }
    data.isVerified = raw['isVerified'];
  }

  if ('isSuspended' in raw) {
    if (typeof raw['isSuspended'] !== 'boolean') {
      return { ok: false, error: 'Status penangguhan tidak valid.' };
    }
    data.isSuspended = raw['isSuspended'];
  }

  return { ok: true, data };
}
