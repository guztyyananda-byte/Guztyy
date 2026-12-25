import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
} from 'lucide-react';
import { applySpeakerDevice } from '../utils/audioDevices';
import { formatCallDuration } from '../utils/chatLogic';
import { Avatar } from './Avatar';

export interface ActiveCallSession {
  callId: number | null;
  partnerId: number;
  partnerName: string;
  partnerAvatar?: string | null;
  callType: 'voice' | 'video';
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connecting' | 'connected';
}

interface CallOverlayProps {
  session: ActiveCallSession;
  remoteStream: MediaStream | null;
  localStream: MediaStream | null;
  speakerId?: string;
  notice: string | null;
  onAccept: () => void;
  onDecline: () => void;
  onHangup: (durationSeconds: number) => void;
  onToggleAudio: (muted: boolean) => void;
  onToggleVideo: (off: boolean) => void;
  onShareScreen: () => void;
}

export function CallOverlay({
  session,
  remoteStream,
  localStream,
  speakerId,
  notice,
  onAccept,
  onDecline,
  onHangup,
  onToggleAudio,
  onToggleVideo,
  onShareScreen,
}: CallOverlayProps) {
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(session.callType === 'voice');
  const [elapsed, setElapsed] = useState(0);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    if (!speakerId) return;
    if (remoteAudioRef.current) {
      void applySpeakerDevice(remoteAudioRef.current, speakerId);
    }
    if (remoteVideoRef.current) {
      void applySpeakerDevice(remoteVideoRef.current, speakerId);
    }
  }, [speakerId, remoteStream]);

  useEffect(() => {
    if (session.status !== 'connected') {
      setElapsed(0);
      return;
    }
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [session.status]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Panggilan dengan ${session.partnerName}`}
      className="fixed inset-0 z-[60] flex flex-col items-center justify-between bg-slate-950 text-white p-6 animate-fade-in"
    >
      {/* Top status */}
      <div className="text-center space-y-1">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-teal-300">
          {session.callType === 'video' ? <Video className="h-3.5 w-3.5" /> : <Phone className="h-3.5 w-3.5" />}
          {session.status === 'ringing'
            ? session.direction === 'incoming'
              ? 'Panggilan masuk...'
              : 'Memanggil...'
            : session.status === 'connecting'
              ? 'Menghubungkan WebRTC...'
              : formatCallDuration(elapsed)}
        </span>
        <h2 className="text-xl font-semibold pt-2">{session.partnerName}</h2>
        {notice && <p className="text-xs text-amber-300 max-w-sm mx-auto pt-1">{notice}</p>}
      </div>

      {/* Media area */}
      <div className="relative flex w-full max-w-2xl flex-1 items-center justify-center my-6 overflow-hidden rounded-3xl bg-slate-900 border border-slate-800">
        {session.callType === 'voice' && (
          <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" aria-hidden="true" />
        )}
        {session.callType === 'video' && remoteStream ? (
          <video ref={remoteVideoRef} autoPlay playsInline className="h-full w-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-4">
            <Avatar name={session.partnerName} avatarUrl={session.partnerAvatar} seed={session.partnerId} size="lg" />
            <p className="text-xs text-slate-400">
              {session.status === 'connected' ? 'Tersambung via WebRTC' : 'Menunggu jawaban...'}
            </p>
          </div>
        )}

        {session.callType === 'video' && localStream && !videoOff && (
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="absolute bottom-3 right-3 h-28 w-20 sm:h-36 sm:w-28 rounded-xl border border-white/20 object-cover shadow-xl bg-black"
          />
        )}
      </div>

      {/* Controls */}
      {session.status === 'ringing' && session.direction === 'incoming' ? (
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={onDecline}
            aria-label="Tolak panggilan"
            className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white hover:bg-red-700 cursor-pointer"
          >
            <PhoneOff className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={onAccept}
            aria-label="Terima panggilan"
            className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
          >
            <Phone className="h-6 w-6" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              onToggleAudio(next);
            }}
            aria-label={muted ? 'Nyalakan mikrofon' : 'Bisukan mikrofon'}
            className={`inline-flex h-12 w-12 items-center justify-center rounded-full transition-colors cursor-pointer ${
              muted ? 'bg-red-500/85 text-white' : 'bg-white/15 hover:bg-white/25'
            }`}
          >
            {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          {session.callType === 'video' && (
            <>
              <button
                type="button"
                onClick={() => {
                  const next = !videoOff;
                  setVideoOff(next);
                  onToggleVideo(next);
                }}
                aria-label={videoOff ? 'Nyalakan kamera' : 'Matikan kamera'}
                className={`inline-flex h-12 w-12 items-center justify-center rounded-full transition-colors cursor-pointer ${
                  videoOff ? 'bg-red-500/85 text-white' : 'bg-white/15 hover:bg-white/25'
                }`}
              >
                {videoOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
              </button>
              <button
                type="button"
                onClick={onShareScreen}
                aria-label="Bagikan layar"
                className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <MonitorUp className="h-5 w-5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onHangup(elapsed)}
            aria-label="Akhiri panggilan"
            className="inline-flex h-12 w-14 items-center justify-center rounded-full bg-red-600 text-white hover:bg-red-700 cursor-pointer"
          >
            <PhoneOff className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}
