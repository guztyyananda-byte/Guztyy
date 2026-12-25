export interface AudioDeviceOption {
  deviceId: string;
  label: string;
  kind: 'audioinput' | 'audiooutput';
}

export interface AudioDevicePreferences {
  microphoneId: string;
  speakerId: string;
}

export const AUDIO_PREFS_STORAGE_KEY = 'obrol_audio_device_prefs';

export const DEFAULT_AUDIO_PREFS: AudioDevicePreferences = {
  microphoneId: '',
  speakerId: '',
};

export function loadAudioDevicePreferences(): AudioDevicePreferences {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_AUDIO_PREFS };
  }
  try {
    const raw = window.localStorage.getItem(AUDIO_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_PREFS };
    const parsed = JSON.parse(raw) as Partial<AudioDevicePreferences>;
    return {
      microphoneId: typeof parsed.microphoneId === 'string' ? parsed.microphoneId : '',
      speakerId: typeof parsed.speakerId === 'string' ? parsed.speakerId : '',
    };
  } catch {
    return { ...DEFAULT_AUDIO_PREFS };
  }
}

export function saveAudioDevicePreferences(prefs: AudioDevicePreferences): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      AUDIO_PREFS_STORAGE_KEY,
      JSON.stringify({
        microphoneId: prefs.microphoneId || '',
        speakerId: prefs.speakerId || '',
      }),
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export interface DeviceInfoLike {
  deviceId: string;
  label: string;
  kind: string;
}

export function filterAndNormalizeDevices(devices: DeviceInfoLike[]): {
  microphones: AudioDeviceOption[];
  speakers: AudioDeviceOption[];
} {
  const microphones: AudioDeviceOption[] = [];
  const speakers: AudioDeviceOption[] = [];
  const seenMicIds = new Set<string>();
  const seenSpeakerIds = new Set<string>();

  for (const d of devices) {
    if (!d || typeof d.deviceId !== 'string') continue;
    if (d.kind === 'audioinput') {
      const id = d.deviceId;
      if (seenMicIds.has(id)) continue;
      seenMicIds.add(id);
      const fallback = id === 'default' ? 'Mikrofon Bawaan Sistem' : `Mikrofon ${microphones.length + 1}`;
      microphones.push({
        deviceId: id,
        label: d.label?.trim() || fallback,
        kind: 'audioinput',
      });
    } else if (d.kind === 'audiooutput') {
      const id = d.deviceId;
      if (seenSpeakerIds.has(id)) continue;
      seenSpeakerIds.add(id);
      const fallback = id === 'default' ? 'Speaker Bawaan Sistem' : `Speaker ${speakers.length + 1}`;
      speakers.push({
        deviceId: id,
        label: d.label?.trim() || fallback,
        kind: 'audiooutput',
      });
    }
  }

  return { microphones, speakers };
}

export function resolvePreferredDeviceId(
  options: AudioDeviceOption[],
  preferredId: string,
): string {
  if (preferredId && options.some((o) => o.deviceId === preferredId)) {
    return preferredId;
  }
  const def = options.find((o) => o.deviceId === 'default');
  if (def) return def.deviceId;
  return options[0]?.deviceId ?? '';
}

export function buildAudioConstraints(microphoneId?: string): MediaTrackConstraints | true {
  const clean = (microphoneId ?? '').trim();
  if (!clean) {
    return {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };
  }
  return {
    deviceId: { ideal: clean },
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };
}

export function supportsSpeakerSelection(): boolean {
  if (typeof HTMLMediaElement === 'undefined') return false;
  return typeof (HTMLMediaElement.prototype as HTMLMediaElement & { setSinkId?: unknown }).setSinkId === 'function';
}

export async function applySpeakerDevice(
  element: HTMLMediaElement | null,
  speakerId?: string,
): Promise<{ ok: boolean; unsupported?: boolean; error?: string }> {
  if (!element || !speakerId) return { ok: true };
  const sinkable = element as HTMLMediaElement & {
    setSinkId?: (id: string) => Promise<void>;
  };
  if (typeof sinkable.setSinkId !== 'function') {
    return { ok: false, unsupported: true };
  }
  try {
    await sinkable.setSinkId(speakerId);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal memilih speaker output.',
    };
  }
}

export function parseRtcUid(raw: string): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  if (!/^\d+$/.test(clean)) return NaN;
  const num = Number(clean);
  if (!Number.isSafeInteger(num) || num < 1 || num > 4294967295) return NaN;
  return num;
}

export function getDeviceLabelById(
  devices: AudioDeviceOption[],
  deviceId: string,
  fallback: string,
): string {
  if (!deviceId) return fallback;
  return devices.find((d) => d.deviceId === deviceId)?.label || fallback;
}
