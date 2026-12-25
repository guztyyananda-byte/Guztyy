import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  Mic,
  RefreshCw,
  ShieldAlert,
  Volume2,
  X,
} from 'lucide-react';
import {
  applySpeakerDevice,
  buildAudioConstraints,
  filterAndNormalizeDevices,
  resolvePreferredDeviceId,
  supportsSpeakerSelection,
  type AudioDeviceOption,
  type AudioDevicePreferences,
} from '../utils/audioDevices';

interface AudioSettingsDrawerProps {
  open: boolean;
  prefs: AudioDevicePreferences;
  onSave: (next: AudioDevicePreferences) => void;
  onClose: () => void;
}

export function AudioSettingsDrawer({
  open,
  prefs,
  onSave,
  onClose,
}: AudioSettingsDrawerProps) {
  const [microphones, setMicrophones] = useState<AudioDeviceOption[]>([]);
  const [speakers, setSpeakers] = useState<AudioDeviceOption[]>([]);
  const [selectedMic, setSelectedMic] = useState(prefs.microphoneId);
  const [selectedSpeaker, setSelectedSpeaker] = useState(prefs.speakerId);
  const [loading, setLoading] = useState(false);
  const [permissionState, setPermissionState] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Mic level tester state
  const [testingMic, setTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [testingSpeaker, setTestingSpeaker] = useState(false);

  const testStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const speakerAudioRef = useRef<HTMLAudioElement | null>(null);

  const speakerSelectable = supportsSpeakerSelection();

  const stopMicTest = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (testStreamRef.current) {
      testStreamRef.current.getTracks().forEach((t) => t.stop());
      testStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setTestingMic(false);
    setMicLevel(0);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setErrorMessage('Browser ini tidak mendukung pemilihan perangkat audio.');
      return;
    }
    setLoading(true);
    setErrorMessage(null);
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const { microphones: mics, speakers: spks } = filterAndNormalizeDevices(list);
      setMicrophones(mics);
      setSpeakers(spks);

      const hasLabels = list.some(
        (d) => (d.kind === 'audioinput' || d.kind === 'audiooutput') && Boolean(d.label?.trim()),
      );
      if (hasLabels) setPermissionState('granted');

      setSelectedMic((cur) => resolvePreferredDeviceId(mics, cur || prefs.microphoneId));
      setSelectedSpeaker((cur) => resolvePreferredDeviceId(spks, cur || prefs.speakerId));
    } catch {
      setErrorMessage('Gagal membaca daftar perangkat audio.');
    } finally {
      setLoading(false);
    }
  }, [prefs.microphoneId, prefs.speakerId]);

  useEffect(() => {
    if (!open) {
      stopMicTest();
      return;
    }
    setSelectedMic(prefs.microphoneId);
    setSelectedSpeaker(prefs.speakerId);
    setStatusMessage(null);
    setErrorMessage(null);
    void refreshDevices();

    const handleDeviceChange = () => {
      void refreshDevices();
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', handleDeviceChange);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange);
      stopMicTest();
    };
  }, [open, prefs.microphoneId, prefs.speakerId, refreshDevices, stopMicTest]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleRequestPermission = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMessage('Browser ini tidak mendukung akses mikrofon.');
      return;
    }
    setErrorMessage(null);
    setLoading(true);
    try {
      const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      tempStream.getTracks().forEach((t) => t.stop());
      setPermissionState('granted');
      await refreshDevices();
      setStatusMessage('Izin mikrofon aktif. Label perangkat telah diperbarui.');
    } catch {
      setPermissionState('denied');
      setErrorMessage('Izin mikrofon ditolak atau tidak ada perangkat mikrofon yang tersedia.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleMicTest = async () => {
    if (testingMic) {
      stopMicTest();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMessage('Uji mikrofon tidak didukung di browser ini.');
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: buildAudioConstraints(selectedMic),
        video: false,
      });
      testStreamRef.current = stream;
      setPermissionState('granted');

      const AudioCtx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        setErrorMessage('AudioContext tidak tersedia untuk mengukur level mikrofon.');
        stopMicTest();
        return;
      }
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const buffer = new Uint8Array(analyser.frequencyBinCount);
      setTestingMic(true);

      const tick = () => {
        analyser.getByteTimeDomainData(buffer);
        let sumSquares = 0;
        for (let i = 0; i < buffer.length; i += 1) {
          const normalized = (buffer[i] - 128) / 128;
          sumSquares += normalized * normalized;
        }
        const rms = Math.sqrt(sumSquares / buffer.length);
        setMicLevel(Math.min(100, Math.round(rms * 320)));
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      setPermissionState('denied');
      setErrorMessage('Tidak dapat membuka mikrofon terpilih untuk pengujian.');
    }
  };

  const handleTestSpeaker = async () => {
    setTestingSpeaker(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const AudioCtx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        setErrorMessage('Browser tidak mendukung AudioContext untuk uji speaker.');
        setTestingSpeaker(false);
        return;
      }
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);
      osc.connect(gain);

      if (speakerSelectable && selectedSpeaker && speakerAudioRef.current) {
        const dest = ctx.createMediaStreamDestination();
        gain.connect(dest);
        speakerAudioRef.current.srcObject = dest.stream;
        const applied = await applySpeakerDevice(speakerAudioRef.current, selectedSpeaker);
        if (!applied.ok && !applied.unsupported) {
          setErrorMessage(applied.error || 'Gagal mengarahkan audio ke speaker terpilih.');
        }
        await speakerAudioRef.current.play().catch(() => undefined);
      } else {
        gain.connect(ctx.destination);
      }

      osc.start();
      osc.stop(ctx.currentTime + 0.45);
      window.setTimeout(() => {
        if (speakerAudioRef.current) {
          speakerAudioRef.current.srcObject = null;
        }
        void ctx.close().catch(() => undefined);
        setTestingSpeaker(false);
      }, 520);
      setStatusMessage('Nada uji speaker dimainkan.');
    } catch {
      setErrorMessage('Gagal memainkan nada uji speaker.');
      setTestingSpeaker(false);
    }
  };

  const handleApplyAndSave = () => {
    stopMicTest();
    onSave({
      microphoneId: selectedMic,
      speakerId: selectedSpeaker,
    });
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Pengaturan Audio"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-sm flex-col border-l border-black/8 dark:border-white/10 bg-[#F2F2F7] dark:bg-[#000000] shadow-2xl animate-drawer-in"
      >
        <audio ref={speakerAudioRef} className="hidden" aria-hidden="true" />

        {/* Drawer Header */}
        <div className="ios-glass flex h-16 items-center justify-between px-5 shrink-0">
          <div>
            <h2 className="text-[16px] font-semibold text-[#000000] dark:text-white">
              Pengaturan Audio
            </h2>
            <p className="text-[12px] text-[#8E8E93]">
              Pilih mikrofon & speaker sebelum panggilan
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void refreshDevices()}
              title="Muat ulang perangkat"
              aria-label="Muat ulang daftar perangkat audio"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pengaturan audio"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto chat-scrollbar p-5 space-y-6">
          {permissionState !== 'granted' && (
            <div className="ios-grouped-card p-4 text-[12px] text-[#3C3C43] dark:text-[#EBEBF5] space-y-2.5">
              <p className="leading-relaxed">
                Izinkan akses mikrofon agar browser dapat menampilkan nama asli setiap perangkat audio Anda.
              </p>
              <button
                type="button"
                onClick={() => void handleRequestPermission()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-full ios-accent-bg px-3.5 py-2 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mic className="h-3.5 w-3.5" />}
                Minta Izin & Muat Label
              </button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-300"
            >
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/35 p-3 text-xs text-emerald-800 dark:text-emerald-300"
            >
              <Check className="h-4 w-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* Microphone selector */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-teal-700 dark:text-teal-400">
                <Mic className="h-4 w-4" />
              </span>
              <label
                htmlFor="audio-mic-select"
                className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
              >
                Mikrofon (Input)
              </label>
            </div>

            <select
              id="audio-mic-select"
              value={selectedMic}
              onChange={(e) => {
                setSelectedMic(e.target.value);
                if (testingMic) stopMicTest();
              }}
              className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            >
              {microphones.length === 0 ? (
                <option value="">Default Sistem (tidak terdeteksi)</option>
              ) : (
                microphones.map((mic) => (
                  <option key={mic.deviceId} value={mic.deviceId}>
                    {mic.label}
                  </option>
                ))
              )}
            </select>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-600 dark:text-slate-400">Level suara mikrofon</span>
                <button
                  type="button"
                  onClick={() => void handleToggleMicTest()}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    testingMic
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {testingMic ? 'Hentikan Uji' : 'Uji Mikrofon'}
                </button>
              </div>
              <div
                role="progressbar"
                aria-label="Indikator volume mikrofon"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={micLevel}
                className="h-2 w-full overflow-hidden rounded-full bg-[#E5E5EA] dark:bg-[#3A3A3C]"
              >
                <div
                  className="h-full rounded-full ios-accent-bg transition-[width] duration-75"
                  style={{ width: `${micLevel}%` }}
                />
              </div>
            </div>
          </section>

          {/* Speaker selector */}
          <section className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-5">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-teal-700 dark:text-teal-400">
                <Volume2 className="h-4 w-4" />
              </span>
              <label
                htmlFor="audio-speaker-select"
                className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
              >
                Speaker (Output)
              </label>
            </div>

            <select
              id="audio-speaker-select"
              value={selectedSpeaker}
              disabled={!speakerSelectable && speakers.length === 0}
              onChange={(e) => setSelectedSpeaker(e.target.value)}
              className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 disabled:opacity-60"
            >
              {speakers.length === 0 ? (
                <option value="">Speaker Bawaan Sistem</option>
              ) : (
                speakers.map((spk) => (
                  <option key={spk.deviceId} value={spk.deviceId}>
                    {spk.label}
                  </option>
                ))
              )}
            </select>

            {!speakerSelectable && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Browser ini tidak mendukung pemilihan output speaker secara langsung (`setSinkId`). Audio akan otomatis diputar di perangkat output default sistem Anda.
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleTestSpeaker()}
              disabled={testingSpeaker}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
            >
              {testingSpeaker ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Volume2 className="h-3.5 w-3.5" />}
              Uji Speaker
            </button>
          </section>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed border-t border-slate-200 dark:border-slate-800 pt-4">
            Pilihan perangkat disimpan secara lokal di browser ini dan langsung diterapkan pada panggilan suara maupun panggilan Agora RTC.
          </p>
        </div>

        {/* Footer actions */}
        <div className="ios-glass flex items-center gap-2.5 border-t border-black/8 dark:border-white/10 px-5 py-3.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-10 rounded-full bg-[#767680]/12 dark:bg-[#2C2C2E] text-[13px] font-medium text-[#000000] dark:text-white hover:opacity-85 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleApplyAndSave}
            className="flex-1 h-10 inline-flex items-center justify-center gap-1.5 rounded-full ios-accent-bg text-[13px] font-semibold text-white hover:opacity-90 cursor-pointer"
          >
            <Check className="h-4 w-4" />
            Simpan Perangkat
          </button>
        </div>
      </aside>
    </div>
  );
}
