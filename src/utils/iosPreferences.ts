export type AccentColorKey = 'blue' | 'teal' | 'indigo' | 'green' | 'pink' | 'orange';
export type BubbleStyleKey = 'ios' | 'rounded' | 'compact';
export type FontScaleKey = 'small' | 'normal' | 'large' | 'xlarge';
export type WallpaperPresetKey = 'ios-clean' | 'sky' | 'sand' | 'lavender' | 'midnight' | 'grid';

export interface IosAccentPreset {
  key: AccentColorKey;
  label: string;
  hex: string;
  hoverHex: string;
  darkHex: string;
  softLight: string;
  softDark: string;
}

export const IOS_ACCENT_PRESETS: IosAccentPreset[] = [
  {
    key: 'blue',
    label: 'Biru iPhone',
    hex: '#007AFF',
    hoverHex: '#0066D6',
    darkHex: '#0A84FF',
    softLight: 'rgba(0, 122, 255, 0.12)',
    softDark: 'rgba(10, 132, 255, 0.22)',
  },
  {
    key: 'green',
    label: 'Hijau iMessage',
    hex: '#34C759',
    hoverHex: '#28A745',
    darkHex: '#30D158',
    softLight: 'rgba(52, 199, 89, 0.14)',
    softDark: 'rgba(48, 209, 88, 0.2)',
  },
  {
    key: 'teal',
    label: 'Teal Segar',
    hex: '#0D9488',
    hoverHex: '#0F766E',
    darkHex: '#2DD4BF',
    softLight: 'rgba(13, 148, 136, 0.12)',
    softDark: 'rgba(45, 212, 191, 0.18)',
  },
  {
    key: 'indigo',
    label: 'Indigo Malam',
    hex: '#5856D6',
    hoverHex: '#4644B8',
    darkHex: '#5E5CE6',
    softLight: 'rgba(88, 86, 214, 0.12)',
    softDark: 'rgba(94, 92, 230, 0.22)',
  },
  {
    key: 'pink',
    label: 'Merah Muda',
    hex: '#FF2D55',
    hoverHex: '#E02449',
    darkHex: '#FF375F',
    softLight: 'rgba(255, 45, 85, 0.11)',
    softDark: 'rgba(255, 55, 95, 0.2)',
  },
  {
    key: 'orange',
    label: 'Oranye Senja',
    hex: '#FF9500',
    hoverHex: '#D97E00',
    darkHex: '#FF9F0A',
    softLight: 'rgba(255, 149, 0, 0.13)',
    softDark: 'rgba(255, 159, 10, 0.22)',
  },
];

export interface IosClientPreferences {
  accent: AccentColorKey;
  bubbleStyle: BubbleStyleKey;
  fontScale: FontScaleKey;
  wallpaper: WallpaperPresetKey;
  reducedMotion: boolean;
  glassEffects: boolean;
  enterToSend: boolean;
  showTimestampsAlways: boolean;
  keepArchivedHidden: boolean;
  saveMediaAuto: boolean;
  autoDownloadWifi: boolean;
  autoDownloadCellular: boolean;
  lowDataCalls: boolean;
  showTypingIndicator: boolean;
  hapticsEnabled: boolean;
  notificationPreview: boolean;
  doNotDisturb: boolean;
  appLockEnabled: boolean;
  appLockMinutes: number;
  callRingtone: 'reflection' | 'classic' | 'chime' | 'silent';
  autoEchoCancel: boolean;
  autoNoiseSuppress: boolean;
  autoGainControl: boolean;
}

export const DEFAULT_IOS_PREFS: IosClientPreferences = {
  accent: 'blue',
  bubbleStyle: 'ios',
  fontScale: 'normal',
  wallpaper: 'ios-clean',
  reducedMotion: false,
  glassEffects: true,
  enterToSend: true,
  showTimestampsAlways: true,
  keepArchivedHidden: true,
  saveMediaAuto: false,
  autoDownloadWifi: true,
  autoDownloadCellular: false,
  lowDataCalls: false,
  showTypingIndicator: true,
  hapticsEnabled: true,
  notificationPreview: true,
  doNotDisturb: false,
  appLockEnabled: false,
  appLockMinutes: 5,
  callRingtone: 'reflection',
  autoEchoCancel: true,
  autoNoiseSuppress: true,
  autoGainControl: true,
};

export const IOS_PREFS_STORAGE_KEY = 'obrol_ios_prefs_v1';

export function getAccentPreset(key: string | null | undefined): IosAccentPreset {
  return IOS_ACCENT_PRESETS.find((p) => p.key === key) ?? IOS_ACCENT_PRESETS[0];
}

export function loadIosPreferences(): IosClientPreferences {
  if (typeof window === 'undefined') return DEFAULT_IOS_PREFS;
  try {
    const raw = window.localStorage.getItem(IOS_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_IOS_PREFS;
    const parsed = JSON.parse(raw) as Partial<IosClientPreferences>;
    return {
      ...DEFAULT_IOS_PREFS,
      ...parsed,
      accent: IOS_ACCENT_PRESETS.some((p) => p.key === parsed.accent)
        ? (parsed.accent as AccentColorKey)
        : DEFAULT_IOS_PREFS.accent,
      bubbleStyle:
        parsed.bubbleStyle === 'ios' ||
        parsed.bubbleStyle === 'rounded' ||
        parsed.bubbleStyle === 'compact'
          ? parsed.bubbleStyle
          : DEFAULT_IOS_PREFS.bubbleStyle,
      fontScale:
        parsed.fontScale === 'small' ||
        parsed.fontScale === 'normal' ||
        parsed.fontScale === 'large' ||
        parsed.fontScale === 'xlarge'
          ? parsed.fontScale
          : DEFAULT_IOS_PREFS.fontScale,
      wallpaper:
        parsed.wallpaper === 'ios-clean' ||
        parsed.wallpaper === 'sky' ||
        parsed.wallpaper === 'sand' ||
        parsed.wallpaper === 'lavender' ||
        parsed.wallpaper === 'midnight' ||
        parsed.wallpaper === 'grid'
          ? parsed.wallpaper
          : DEFAULT_IOS_PREFS.wallpaper,
      appLockMinutes:
        typeof parsed.appLockMinutes === 'number' && [0, 1, 5, 15, 60].includes(parsed.appLockMinutes)
          ? parsed.appLockMinutes
          : DEFAULT_IOS_PREFS.appLockMinutes,
    };
  } catch {
    return DEFAULT_IOS_PREFS;
  }
}

export function saveIosPreferences(prefs: IosClientPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(IOS_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function applyIosPreferencesToDom(prefs: IosClientPreferences): void {
  if (typeof document === 'undefined') return;
  const preset = getAccentPreset(prefs.accent);
  const root = document.documentElement;
  root.style.setProperty('--ios-accent', preset.hex);
  root.style.setProperty('--ios-accent-hover', preset.hoverHex);
  root.style.setProperty('--ios-accent-dark', preset.darkHex);
  root.style.setProperty('--ios-accent-soft', preset.softLight);
  root.style.setProperty('--ios-accent-soft-dark', preset.softDark);
  root.dataset.accent = preset.key;
  root.dataset.glass = prefs.glassEffects ? 'on' : 'off';
  root.dataset.reduceMotion = prefs.reducedMotion ? 'on' : 'off';
}

export function getIosWallpaperClasses(wallpaper: string | null | undefined): string {
  switch (wallpaper) {
    case 'sky':
      return 'bg-gradient-to-b from-[#EAF4FF] via-[#F4F9FF] to-[#E5F1FF] dark:from-[#061325] dark:via-[#081A30] dark:to-[#040D1A]';
    case 'sand':
      return 'bg-gradient-to-b from-[#FAF4EC] via-[#F7EFE4] to-[#F3E9DB] dark:from-[#1B1712] dark:via-[#16130F] dark:to-[#110E0B]';
    case 'lavender':
      return 'bg-gradient-to-b from-[#F4F0FF] via-[#F8F5FF] to-[#EEE8FF] dark:from-[#141024] dark:via-[#110D1E] dark:to-[#0B0814]';
    case 'midnight':
      return 'bg-[#F2F2F7] dark:bg-[#000000]';
    case 'grid':
      return 'chat-wallpaper-grid bg-[#F2F2F7] dark:bg-[#0A0A0C]';
    case 'teal':
      return 'bg-[#EAF5F3] dark:bg-[#0A1819]';
    case 'clean':
    case 'ios-clean':
    default:
      return 'bg-[#FFFFFF] dark:bg-[#000000]';
  }
}

export function getIosFontClass(scale: string | null | undefined): string {
  switch (scale) {
    case 'small':
      return 'text-[13px] leading-[1.42]';
    case 'large':
      return 'text-[16px] leading-[1.48]';
    case 'xlarge':
      return 'text-[18px] leading-[1.52]';
    case 'normal':
    default:
      return 'text-[14.5px] leading-[1.45]';
  }
}

export function getIosBubbleShapeClass(
  style: BubbleStyleKey,
  isMine: boolean,
  isFirstInCluster: boolean,
  isLastInCluster: boolean,
): string {
  if (style === 'compact') {
    return 'rounded-2xl px-3 py-1.5';
  }
  if (style === 'rounded') {
    return 'rounded-[22px] px-4 py-2.5';
  }
  // Authentic iMessage / iOS clustered corner radii
  if (isMine) {
    const top = isFirstInCluster ? 'rounded-tr-[20px]' : 'rounded-tr-[7px]';
    const bottom = isLastInCluster ? 'rounded-br-[6px]' : 'rounded-br-[7px]';
    return `rounded-l-[20px] ${top} ${bottom} px-3.5 py-2`;
  }
  const top = isFirstInCluster ? 'rounded-tl-[20px]' : 'rounded-tl-[7px]';
  const bottom = isLastInCluster ? 'rounded-bl-[6px]' : 'rounded-bl-[7px]';
  return `rounded-r-[20px] ${top} ${bottom} px-3.5 py-2`;
}

export function triggerHaptic(enabled = true, durationMs = 12): void {
  if (!enabled || typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // ignore unsupported vibration API
  }
}

export function estimateLocalStorageBytes(): number {
  if (typeof window === 'undefined') return 0;
  try {
    let total = 0;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      const v = window.localStorage.getItem(k) || '';
      total += (k.length + v.length) * 2;
    }
    return total;
  } catch {
    return 0;
  }
}

export function clearObrolDraftCache(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('obrol_draft_')) keysToRemove.push(k);
    }
    for (const k of keysToRemove) window.localStorage.removeItem(k);
    return keysToRemove.length;
  } catch {
    return 0;
  }
}

export function formatLocalDateTimeFull(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function countMessageStats(text: string): { words: number; chars: number } {
  const clean = text.trim();
  if (!clean) return { words: 0, chars: 0 };
  return {
    words: clean.split(/\s+/).filter(Boolean).length,
    chars: text.length,
  };
}
