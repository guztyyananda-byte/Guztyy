import { useCallback, useEffect, useRef, useState } from 'react';
import AgoraRTC, {
  type IAgoraRTCClient,
  type IAgoraRTCRemoteUser,
  type IMicrophoneAudioTrack,
} from 'agora-rtc-sdk-ng';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import {
  filterAndNormalizeDevices,
  getDeviceLabelById,
  parseRtcUid,
  type AudioDeviceOption,
  type AudioDevicePreferences,
} from '../utils/audioDevices';

interface AgoraVoicePanelProps {
  audioPrefs: AudioDevicePreferences;
  onOpenAudioSettings: () => void;
}

type AgoraStatus = 'idle' | 'joining' | 'joined';

const DEFAULT_APP_ID = String(import.meta.env.VITE_AGORA_APP_ID || '').trim();

export function AgoraVoicePanel({
  audioPrefs,
  onOpenAudioSettings,
}: AgoraVoicePanelProps) {
  const [appId, setAppId] = useState(DEFAULT_APP_ID);
  const [channel, setChannel] = useState('obrol-voice');
  const [uidInput, setUidInput] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);

  const [status, setStatus] = useState<AgoraStatus>('idle');
  const [muted, setMuted] = useState(false);
  const [localUid, setLocalUid] = useState<string | number | null>(null);
  const [remoteUids, setRemoteUids] = useState<Array<string | number>>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mediaConfirmed, setMediaConfirmed] = useState(false);

  const [microphones, setMicrophones] = useState<AudioDeviceOption[]>([]);
  const [speakers, setSpeakers] = useState<AudioDeviceOption[]>([]);

  const clientRef = useRef<IAgoraRTCClient | null>(null);
  const localAudioTrackRef = useRef<IMicrophoneAudioTrack | null>(null);
  const remoteUsersRef = useRef<Map<string | number, IAgoraRTCRemoteUser>>(new Map());

  const refreshDeviceLabels = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const norm = filterAndNormalizeDevices(list);
      setMicrophones(norm.microphones);
      setSpeakers(norm.speakers);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshDeviceLabels();
  }, [refreshDeviceLabels, audioPrefs.microphoneId, audioPrefs.speakerId]);

  // Apply speaker / mic selection changes live if already in a call
  useEffect(() => {
    if (status !== 'joined') return;
    if (audioPrefs.microphoneId && localAudioTrackRef.current) {
      void localAudioTrackRef.current
        .setDevice(audioPrefs.microphoneId)
        .catch(() => setNotice('Tidak dapat mengganti mikrofon saat panggilan berlangsung.'));
    }
  }, [audioPrefs.microphoneId, status]);

  useEffect(() => {
    if (status !== 'joined' || !audioPrefs.speakerId) return;
    remoteUsersRef.current.forEach((remoteUser) => {
      if (remoteUser.audioTrack) {
        void remoteUser.audioTrack.setPlaybackDevice(audioPrefs.speakerId).catch(() => {
          setNotice('Browser tidak mendukung perpindahan speaker langsung (`setPlaybackDevice`).');
        });
      }
    });
  }, [audioPrefs.speakerId, status]);

  const handleLeave = useCallback(async () => {
    const client = clientRef.current;
    const localTrack = localAudioTrackRef.current;

    try {
      if (localTrack) {
        if (client) {
          await client.unpublish([localTrack]).catch(() => undefined);
        }
        localTrack.stop();
        localTrack.close();
        localAudioTrackRef.current = null;
      }
      if (client) {
        client.removeAllListeners();
        await client.leave().catch(() => undefined);
        clientRef.current = null;
      }
    } finally {
      remoteUsersRef.current.clear();
      setRemoteUids([]);
      setLocalUid(null);
      setMuted(false);
      setMediaConfirmed(false);
      setStatus('idle');
    }
  }, []);

  useEffect(() => {
    return () => {
      void handleLeave();
    };
  }, [handleLeave]);

  const handleJoin = async () => {
    const cleanAppId = appId.trim();
    const cleanChannel = channel.trim();
    const cleanToken = token.trim();
    const parsedUid = parseRtcUid(uidInput);

    if (!cleanAppId) {
      setError('Masukkan App ID dari Agora Console (proyek MDy-uc9fu).');
      return;
    }
    if (!cleanChannel) {
      setError('Masukkan nama channel.');
      return;
    }
    if (Number.isNaN(parsedUid)) {
      setError('UID harus kosong (otomatis) atau angka bulat 1 sampai 4294967295.');
      return;
    }

    setError(null);
    setNotice(null);
    setMediaConfirmed(false);
    setStatus('joining');

    try {
      // Communication profile (rtc), audio-only: never create video tracks
      const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
      clientRef.current = client;

      client.on('user-published', async (user, mediaType) => {
        if (mediaType !== 'audio') return;
        await client.subscribe(user, 'audio');
        remoteUsersRef.current.set(user.uid, user);
        setRemoteUids(Array.from(remoteUsersRef.current.keys()));

        const remoteAudioTrack = user.audioTrack;
        if (remoteAudioTrack) {
          remoteAudioTrack.play();
          if (audioPrefs.speakerId) {
            await remoteAudioTrack.setPlaybackDevice(audioPrefs.speakerId).catch(() => {
              setNotice('Speaker pilihan tidak didukung oleh browser ini; menggunakan output default.');
            });
          }
        }
      });

      client.on('user-unpublished', (user, mediaType) => {
        if (mediaType !== 'audio') return;
        remoteUsersRef.current.delete(user.uid);
        setRemoteUids(Array.from(remoteUsersRef.current.keys()));
      });

      client.on('user-left', (user) => {
        remoteUsersRef.current.delete(user.uid);
        setRemoteUids(Array.from(remoteUsersRef.current.keys()));
      });

      client.on('token-privilege-will-expire', () => {
        setNotice('Token sementara akan segera kedaluwarsa. Untuk produksi, perbarui token dari server.');
      });

      const joinedUid = await client.join(
        cleanAppId,
        cleanChannel,
        cleanToken || null,
        parsedUid,
      );
      setLocalUid(joinedUid);

      const micTrack = await AgoraRTC.createMicrophoneAudioTrack({
        microphoneId: audioPrefs.microphoneId || undefined,
        encoderConfig: 'speech_standard',
      });
      localAudioTrackRef.current = micTrack;

      await client.publish([micTrack]);
      setMuted(false);
      setStatus('joined');
      await refreshDeviceLabels();
    } catch (err) {
      await handleLeave();
      const raw = err instanceof Error ? err.message : 'Gagal bergabung ke channel Agora.';
      if (/invalid token|dynamic key/i.test(raw)) {
        setError('Token tidak valid atau tidak cocok dengan channel/UID. Buat Temp Token per UID di Agora Console.');
      } else if (/permission|notallowed/i.test(raw)) {
        setError('Izin mikrofon ditolak browser. Aktifkan izin mikrofon lalu coba kembali.');
      } else {
        setError(raw);
      }
    }
  };

  const handleToggleMute = async () => {
    const track = localAudioTrackRef.current;
    if (!track) return;
    const next = !muted;
    await track.setMuted(next);
    setMuted(next);
  };

  const selectedMicLabel = getDeviceLabelById(
    microphones,
    audioPrefs.microphoneId,
    'Mikrofon bawaan sistem',
  );
  const selectedSpeakerLabel = getDeviceLabelById(
    speakers,
    audioPrefs.speakerId,
    'Speaker bawaan sistem',
  );

  return (
    <section
      aria-label="Panggilan Suara Agora RTC"
      className="ios-grouped-card p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[16px] font-semibold text-[#000000] dark:text-white">
              Panggilan Suara Agora RTC
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium shrink-0 ${
                status === 'joined'
                  ? 'bg-[#34C759]/15 text-[#248A3D] dark:text-[#30D158]'
                  : 'bg-[#767680]/12 dark:bg-[#2C2C2E] text-[#6D6D72] dark:text-[#AEAEB2]'
              }`}
            >
              {status === 'joined' ? 'Tersambung' : status === 'joining' ? 'Menyambung...' : 'Audio Saja'}
            </span>
          </div>
          <p className="mt-1 text-[12px] text-[#8E8E93] leading-relaxed">
            Profil <strong>Communication</strong> (SDK Web 4.x) · Proyek Console <span className="font-mono">MDy-uc9fu</span>. Tidak membuat track video atau kontrol kamera.
          </p>
        </div>
      </div>

      {/* Selected devices preview */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[11px] bg-[#F2F2F7] dark:bg-[#2C2C2E]/75 px-3.5 py-2.5 text-[12px] text-[#3C3C43] dark:text-[#EBEBF5]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
          <span className="truncate max-w-full">
            <strong>Mikrofon:</strong> {selectedMicLabel}
          </span>
          <span className="truncate max-w-full">
            <strong>Speaker:</strong> {selectedSpeakerLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenAudioSettings}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium ios-accent-text hover:opacity-80 cursor-pointer shrink-0"
        >
          <SlidersHorizontal className="h-3 w-3" />
          Ubah perangkat
        </button>
      </div>

      {/* Readiness note */}
      <div className="rounded-xl border border-sky-200/70 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 px-3.5 py-2.5 text-[11px] text-sky-900 dark:text-sky-200 leading-relaxed">
        <strong>Kesiapan CLI:</strong> CLI <span className="font-mono">agora</span> belum terpasang di lingkungan sandbox ini sehingga pemeriksaan control-plane untuk <span className="font-mono">MDy-uc9fu</span> belum dijalankan otomatis. Gunakan <strong>Temp Token</strong> dari Agora Console → <em className="pr-0.5">Manage credentials</em> → <em className="pr-0.5">Generate Temp Token</em>{' '}(satu token per UID saat uji 2 tab browser).
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200"
        >
          {notice}
        </div>
      )}

      {status !== 'joined' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="agora-app-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Agora App ID
              </label>
              <input
                id="agora-app-id"
                type="text"
                autoComplete="off"
                placeholder="Tempel App ID proyek MDy-uc9fu"
                value={appId}
                onChange={(e) => setAppId(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>

            <div>
              <label htmlFor="agora-channel" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nama Channel
              </label>
              <input
                id="agora-channel"
                type="text"
                autoComplete="off"
                placeholder="obrol-voice"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>

            <div>
              <label htmlFor="agora-uid" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                RTC UID <span className="font-normal text-slate-400">(opsional, unik per tab)</span>
              </label>
              <input
                id="agora-uid"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Mis. 1001 atau 1002"
                value={uidInput}
                onChange={(e) => setUidInput(e.target.value.replace(/\D/g, ''))}
                className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>

            <div>
              <label htmlFor="agora-token" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Temp Token Console
              </label>
              <div className="relative">
                <input
                  id="agora-token"
                  type={showToken ? 'text' : 'password'}
                  autoComplete="off"
                  placeholder="Tempel Temp Token sesuai channel & UID"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3 pr-9 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  aria-label={showToken ? 'Sembunyikan token' : 'Tampilkan token'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Untuk produksi, terbitkan token dari server terpercaya (App Certificate tetap di server).
            </span>
            <button
              type="button"
              onClick={() => void handleJoin()}
              disabled={status === 'joining'}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full ios-accent-bg px-5 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-60 cursor-pointer shrink-0"
            >
              {status === 'joining' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <PhoneCall className="h-4 w-4" />
              )}
              {status === 'joining' ? 'Menyambung...' : 'Gabung Panggilan Suara'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                Channel: <span className="font-mono">{channel}</span>
              </span>
              <span className="font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                UID Anda: {String(localUid ?? '-')}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <Users className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <span>
                {remoteUids.length === 0
                  ? 'Menunggu peserta kedua bergabung ke channel yang sama...'
                  : `Peserta jarak jauh tersambung (${remoteUids.length}): ${remoteUids.map(String).join(', ')}`}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleMute()}
                aria-label={muted ? 'Nyalakan mikrofon Agora' : 'Bisukan mikrofon Agora'}
                className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-medium transition-colors cursor-pointer ${
                  muted
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                {muted ? 'Mikrofon Dibisukan' : 'Bisukan Mikrofon'}
              </button>

              <button
                type="button"
                onClick={() => void handleLeave()}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-red-600 px-4 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                <PhoneOff className="h-4 w-4" />
                Keluar
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={mediaConfirmed}
                onChange={(e) => setMediaConfirmed(e.target.checked)}
                className="h-4 w-4 accent-teal-700 rounded"
              />
              <span className="inline-flex items-center gap-1">
                {mediaConfirmed && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                Saya mendengar audio peserta lain
              </span>
            </label>
          </div>
        </div>
      )}
    </section>
  );
}
