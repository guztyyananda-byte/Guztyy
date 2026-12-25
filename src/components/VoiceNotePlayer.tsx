import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Pause, Play } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatCallDuration } from '../utils/chatLogic';

interface VoiceNotePlayerProps {
  messageId: number;
  isMine: boolean;
}

const SPEEDS = [1, 1.5, 2] as const;

export function VoiceNotePlayer({ messageId, isMine }: VoiceNotePlayerProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [failed, setFailed] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    let active = true;
    let url: string | null = null;
    const load = async () => {
      try {
        const res = await authFetch(`/api/attachments/${messageId}`);
        if (!res.ok) throw new Error('Audio fetch failed');
        const blob = await res.blob();
        if (!active) return;
        url = URL.createObjectURL(blob);
        setBlobUrl(url);
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [messageId]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !blobUrl) return;
    if (playing) {
      el.pause();
    } else {
      void el.play();
    }
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEEDS[nextIdx];
    }
  };

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className={`mb-1 flex items-center gap-2.5 rounded-xl px-2.5 py-2 min-w-[215px] max-w-[280px] ${
        isMine ? 'bg-teal-800/55 text-white' : 'bg-slate-100 dark:bg-slate-700/70 text-slate-900 dark:text-slate-100'
      }`}
    >
      {blobUrl && (
        <audio
          ref={audioRef}
          src={blobUrl}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
          }}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        />
      )}

      <button
        type="button"
        disabled={loading || failed || !blobUrl}
        onClick={togglePlay}
        aria-label={playing ? 'Jeda pesan suara' : 'Putar pesan suara'}
        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 cursor-pointer disabled:opacity-50 ${
          isMine
            ? 'bg-white text-teal-800'
            : 'bg-teal-700 text-white'
        }`}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : playing ? (
          <Pause className="h-4 w-4" />
        ) : (
          <Play className="h-4 w-4 translate-x-0.5" />
        )}
      </button>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div
          className={`relative h-1.5 w-full overflow-hidden rounded-full cursor-pointer ${
            isMine ? 'bg-white/25' : 'bg-slate-300 dark:bg-slate-600'
          }`}
          onClick={(e) => {
            if (!audioRef.current || !duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            audioRef.current.currentTime = ratio * duration;
          }}
        >
          <div
            className={`h-full rounded-full transition-all duration-100 ${
              isMine ? 'bg-white' : 'bg-teal-700 dark:bg-teal-400'
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums opacity-85">
          <span className="inline-flex items-center gap-1">
            <Mic className="h-2.5 w-2.5" />
            {failed ? 'Gagal memuat' : formatCallDuration(playing ? currentTime : duration)}
          </span>
          <button
            type="button"
            onClick={cycleSpeed}
            title="Ubah kecepatan putar"
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer ${
              isMine ? 'bg-white/15 hover:bg-white/25' : 'bg-slate-200 dark:bg-slate-600 hover:opacity-80'
            }`}
          >
            {SPEEDS[speedIdx]}x
          </button>
        </div>
      </div>
    </div>
  );
}
