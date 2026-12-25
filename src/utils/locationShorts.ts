export interface SharedLocationDTO {
  userId: number;
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  lat: number;
  lng: number;
  accuracy: number | null;
  label: string;
  note: string;
  isSharing: boolean;
  updatedAt: string;
  isMe: boolean;
  isOnline: boolean;
}

export interface ShortVideoItem {
  id: string;
  videoId: string;
  title: string;
  creator: string;
  category: string;
  description: string;
  custom?: boolean;
}

export const CURATED_SHORTS: ShortVideoItem[] = [
  {
    id: 'short-costarica',
    videoId: 'LXb3EKWsInQ',
    title: 'Alam Tropis 4K HDR yang Menenangkan',
    creator: 'Jacob + Katie Schwarz',
    category: 'Alam & Travel',
    description: 'Nikmati cuplikan hutan hujan, air terjun, dan satwa tropis jernih langsung di dalam Obrol.',
  },
  {
    id: 'short-nature-relax',
    videoId: 'BHACKCNDMW8',
    title: 'Panorama Alam & Musik Relaksasi',
    creator: 'Cat Trumpet',
    category: 'Musik & Chill',
    description: 'Cocok menemani waktu santai, membaca, atau fokus bekerja sambil membuka obrolan.',
  },
  {
    id: 'short-bbb',
    videoId: 'aqz-KE-bpKQ',
    title: 'Big Buck Bunny 4K — Film Pendek',
    creator: 'Blender Foundation',
    category: 'Animasi',
    description: 'Animasi pendek klasik penuh warna dalam kualitas tajam langsung dari youtube.com.',
  },
  {
    id: 'short-sintel',
    videoId: 'eRsGyueVLvQ',
    title: 'Sintel — Animasi Sinematik',
    creator: 'Blender Foundation',
    category: 'Animasi',
    description: 'Kisah petualangan pendek dengan visual sinematik dari kreator Blender.',
  },
  {
    id: 'short-zoo',
    videoId: 'jNQXAC9IVRw',
    title: 'Me at the zoo — Video Pertama YouTube',
    creator: 'jawed',
    category: 'Klasik',
    description: 'Potongan sejarah internet berdurasi singkat yang langsung bisa diputar di sini.',
  },
];

export const CUSTOM_SHORTS_STORAGE_KEY = 'obrol_custom_shorts_v1';

/**
 * Great-circle distance in kilometers using the Haversine formula.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function formatDistanceId(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '-';
  if (km < 1) {
    return `${Math.max(1, Math.round(km * 1000))} m`;
  }
  if (km < 10) {
    return `${km.toFixed(1).replace('.', ',')} km`;
  }
  return `${Math.round(km)} km`;
}

export function formatRelativeLocationTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Baru saja';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} hari lalu`;
}

export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Parses a YouTube Shorts, Watch, Embed, or youtu.be URL (or raw 11-char ID).
 */
export function parseYouTubeVideoId(raw: string): string | null {
  const input = raw.trim();
  if (!input) return null;

  if (/^[A-Za-z0-9_-]{11}$/.test(input)) {
    return input;
  }

  try {
    const withProto = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const url = new URL(withProto);
    const host = url.hostname.replace(/^www\.|^m\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return /^[A-Za-z0-9_-]{11}$/.test(seg) ? seg : null;
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;

      const parts = url.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live' || p === 'v');
      if (markerIdx >= 0 && parts[markerIdx + 1]) {
        const candidate = parts[markerIdx + 1];
        return /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function buildYouTubeEmbedUrl(videoId: string, autoplay = true): string {
  const safeId = /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : '';
  if (!safeId) return '';
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    autoplay: autoplay ? '1' : '0',
  });
  return `https://www.youtube.com/embed/${safeId}?${params.toString()}`;
}

export function buildGoogleMapsExternalUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function loadCustomShorts(): ShortVideoItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_SHORTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ShortVideoItem[];
    return Array.isArray(parsed) ? parsed.filter((s) => parseYouTubeVideoId(s.videoId) !== null) : [];
  } catch {
    return [];
  }
}

export function saveCustomShorts(items: ShortVideoItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_SHORTS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}
