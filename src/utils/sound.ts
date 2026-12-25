export type SoundTone =
  | 'tritone'
  | 'note'
  | 'aurora'
  | 'bamboo'
  | 'chord'
  | 'droplet'
  | 'pulse'
  | 'chime'
  | 'bell'
  | 'soft';

export type SoundCategory = 'Klasik' | 'Modern' | 'Alami' | 'Minimal';

export interface SoundToneOption {
  key: SoundTone;
  label: string;
  desc: string;
  category: SoundCategory;
  durationLabel: string;
}

export interface SoundPreferences {
  enabled: boolean;
  playSentPop: boolean;
  browserNotifications: boolean;
  tone: SoundTone;
  volume: number; // 0 to 1
}

export const SOUND_CATEGORIES: Array<'Semua' | SoundCategory> = [
  'Semua',
  'Klasik',
  'Modern',
  'Alami',
  'Minimal',
];

export const SOUND_TONE_OPTIONS: SoundToneOption[] = [
  {
    key: 'tritone',
    label: 'Tri-Tone (iOS)',
    desc: 'Nada tiga ketuk klasik ikonik khas iPhone',
    category: 'Klasik',
    durationLabel: '0.6d',
  },
  {
    key: 'note',
    label: 'Note',
    desc: 'Dentingan kristal singkat, jernih, dan modern',
    category: 'Modern',
    durationLabel: '0.3d',
  },
  {
    key: 'aurora',
    label: 'Aurora',
    desc: 'Harmoni berkilau naik ala nada iOS terbaru',
    category: 'Modern',
    durationLabel: '0.7d',
  },
  {
    key: 'bamboo',
    label: 'Bamboo',
    desc: 'Ketukan kayu lembut yang hangat dan organik',
    category: 'Alami',
    durationLabel: '0.4d',
  },
  {
    key: 'chord',
    label: 'Chord',
    desc: 'Akor piano elektrik lembut berlapis tiga nada',
    category: 'Klasik',
    durationLabel: '0.6d',
  },
  {
    key: 'droplet',
    label: 'Tetesan Air',
    desc: 'Efek gelembung air jernih dengan pantulan halus',
    category: 'Alami',
    durationLabel: '0.3d',
  },
  {
    key: 'pulse',
    label: 'Pulse',
    desc: 'Gema ganda ritmis yang tegas namun elegan',
    category: 'Modern',
    durationLabel: '0.5d',
  },
  {
    key: 'chime',
    label: 'Chime Lembut',
    desc: 'Dua nada halus untuk fokus kerja harian',
    category: 'Alami',
    durationLabel: '0.4d',
  },
  {
    key: 'bell',
    label: 'Lonceng Kaca',
    desc: 'Bunyi lonceng kristal sedikit lebih panjang',
    category: 'Klasik',
    durationLabel: '0.7d',
  },
  {
    key: 'soft',
    label: 'Pop Tenang',
    desc: 'Sangat lembut dan tidak mencolok di ruangan sepi',
    category: 'Minimal',
    durationLabel: '0.2d',
  },
];

const VALID_TONE_SET = new Set<string>(SOUND_TONE_OPTIONS.map((t) => t.key));

export function isValidSoundTone(value: unknown): value is SoundTone {
  return typeof value === 'string' && VALID_TONE_SET.has(value);
}

export function getSoundToneOption(tone: SoundTone): SoundToneOption {
  return SOUND_TONE_OPTIONS.find((t) => t.key === tone) ?? SOUND_TONE_OPTIONS[0];
}

export function filterSoundTones(category: 'Semua' | SoundCategory): SoundToneOption[] {
  if (category === 'Semua') return SOUND_TONE_OPTIONS;
  return SOUND_TONE_OPTIONS.filter((t) => t.category === category);
}

export const DEFAULT_SOUND_PREFS: SoundPreferences = {
  enabled: true,
  playSentPop: true,
  browserNotifications: false,
  tone: 'tritone',
  volume: 0.65,
};

const STORAGE_KEY = 'obrol_sound_prefs_v1';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function loadSoundPreferences(): SoundPreferences {
  if (typeof window === 'undefined') return DEFAULT_SOUND_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SOUND_PREFS;
    const parsed = JSON.parse(raw) as Partial<SoundPreferences>;
    const validTone: SoundTone = isValidSoundTone(parsed.tone)
      ? parsed.tone
      : DEFAULT_SOUND_PREFS.tone;
    return {
      enabled:
        typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_SOUND_PREFS.enabled,
      playSentPop:
        typeof parsed.playSentPop === 'boolean'
          ? parsed.playSentPop
          : DEFAULT_SOUND_PREFS.playSentPop,
      browserNotifications:
        typeof parsed.browserNotifications === 'boolean'
          ? parsed.browserNotifications
          : DEFAULT_SOUND_PREFS.browserNotifications,
      tone: validTone,
      volume:
        typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 1
          ? parsed.volume
          : DEFAULT_SOUND_PREFS.volume,
    };
  } catch {
    return DEFAULT_SOUND_PREFS;
  }
}

export function saveSoundPreferences(prefs: SoundPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function unlockAudio(): void {
  getAudioContext();
}

export function playIncomingSound(prefs: SoundPreferences, isBackground = false): void {
  if (!prefs.enabled || prefs.volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const gainScale = prefs.volume * (isBackground ? 0.22 : 0.16);

  const scheduleTone = (
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType,
    level = 1,
    endFreq?: number,
    attack = 0.012,
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    if (typeof endFreq === 'number') {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + startOffset + duration * 0.85);
    }
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0002, gainScale * level),
      now + startOffset + attack,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.025);
  };

  switch (prefs.tone) {
    case 'tritone':
      scheduleTone(987.77, 0, 0.16, 'triangle', 1.0);
      scheduleTone(783.99, 0.13, 0.16, 'triangle', 0.95);
      scheduleTone(1318.51, 0.26, 0.36, 'sine', 1.0);
      scheduleTone(2637.02, 0.26, 0.22, 'sine', 0.22);
      break;
    case 'note':
      scheduleTone(1046.5, 0, 0.26, 'sine', 1.0);
      scheduleTone(1567.98, 0.025, 0.19, 'triangle', 0.65);
      scheduleTone(2093.0, 0.04, 0.14, 'sine', 0.2);
      break;
    case 'aurora':
      scheduleTone(523.25, 0, 0.36, 'sine', 0.72);
      scheduleTone(659.25, 0.06, 0.38, 'sine', 0.78);
      scheduleTone(783.99, 0.12, 0.42, 'sine', 0.85);
      scheduleTone(1046.5, 0.19, 0.48, 'triangle', 0.55);
      scheduleTone(1567.98, 0.26, 0.42, 'sine', 0.32);
      break;
    case 'bamboo':
      scheduleTone(440, 0, 0.095, 'triangle', 0.9, 310, 0.005);
      scheduleTone(880, 0, 0.055, 'sine', 0.35, 620, 0.004);
      scheduleTone(587.33, 0.11, 0.13, 'triangle', 0.95, 420, 0.005);
      scheduleTone(1174.66, 0.11, 0.08, 'sine', 0.3, 880, 0.004);
      break;
    case 'chord':
      scheduleTone(523.25, 0, 0.52, 'triangle', 0.62);
      scheduleTone(659.25, 0.02, 0.5, 'sine', 0.58);
      scheduleTone(783.99, 0.04, 0.48, 'sine', 0.55);
      scheduleTone(987.77, 0.06, 0.46, 'sine', 0.42);
      break;
    case 'droplet':
      scheduleTone(540, 0, 0.14, 'sine', 0.9, 1280, 0.006);
      scheduleTone(760, 0.13, 0.17, 'sine', 0.62, 1640, 0.006);
      break;
    case 'pulse':
      scheduleTone(880, 0, 0.13, 'sine', 0.88, undefined, 0.008);
      scheduleTone(1318.51, 0.01, 0.11, 'triangle', 0.35, undefined, 0.008);
      scheduleTone(1174.66, 0.16, 0.24, 'sine', 0.92, undefined, 0.008);
      scheduleTone(1760, 0.17, 0.18, 'triangle', 0.28, undefined, 0.008);
      break;
    case 'chime':
      scheduleTone(587.33, 0, 0.24, 'sine', 0.9);
      scheduleTone(880, 0.09, 0.32, 'sine', 0.92);
      break;
    case 'bell':
      scheduleTone(783.99, 0, 0.46, 'triangle', 0.82);
      scheduleTone(1174.66, 0.03, 0.38, 'sine', 0.68);
      scheduleTone(2349.32, 0.03, 0.26, 'sine', 0.22);
      break;
    case 'soft':
    default:
      scheduleTone(523.25, 0, 0.15, 'sine', 0.72);
      scheduleTone(659.25, 0.065, 0.17, 'sine', 0.68);
      break;
  }
}

export function playSentSound(prefs: SoundPreferences): void {
  if (!prefs.enabled || !prefs.playSentPop || prefs.volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(520, now);
  osc.frequency.exponentialRampToValueAtTime(880, now + 0.055);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(prefs.volume * 0.055, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.09);
}

export function playPreviewTone(tone: SoundTone, volume = 0.65): void {
  playIncomingSound(
    { enabled: true, playSentPop: false, browserNotifications: false, tone, volume },
    false,
  );
}
