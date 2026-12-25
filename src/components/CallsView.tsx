import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Loader2,
  Phone,
  PhoneMissed,
  SlidersHorizontal,
  Video,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { CallLogDTO, DirectoryUser } from '../types/chat';
import type { AudioDevicePreferences } from '../utils/audioDevices';
import { formatCallDuration, formatRoomTimestamp } from '../utils/chatLogic';
import { AgoraVoicePanel } from './AgoraVoicePanel';
import { Avatar } from './Avatar';

interface CallsViewProps {
  onlineUserIds: number[];
  audioPrefs: AudioDevicePreferences;
  onOpenAudioSettings: () => void;
  onStartCall: (partner: DirectoryUser, callType: 'voice' | 'video') => void;
}

export function CallsView({
  onlineUserIds,
  audioPrefs,
  onOpenAudioSettings,
  onStartCall,
}: CallsViewProps) {
  const [calls, setCalls] = useState<CallLogDTO[]>([]);
  const [contacts, setContacts] = useState<DirectoryUser[]>([]);
  const [loading, setLoading] = useState(true);
  const onlineSet = new Set(onlineUserIds);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, uRes] = await Promise.all([
        authFetch('/api/calls'),
        authFetch('/api/users'),
      ]);
      if (cRes.ok) {
        const data = (await cRes.json()) as { calls?: CallLogDTO[] };
        setCalls(data.calls ?? []);
      }
      if (uRes.ok) {
        const data = (await uRes.json()) as { users?: DirectoryUser[] };
        setContacts(data.users ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div className="flex h-full w-full flex-col bg-[#F2F2F7] dark:bg-[#000000] overflow-hidden">
      <header className="ios-glass sticky top-0 z-10 flex items-center justify-between gap-3 px-4 sm:px-6 pt-3 pb-3 shrink-0">
        <div className="min-w-0">
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.03em] text-[#000000] dark:text-white leading-none">
            Panggilan
          </h1>
          <p className="mt-1 truncate text-[12px] text-[#8E8E93]">
            Panggilan suara Agora RTC & panggilan WebRTC langsung
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAudioSettings}
          aria-label="Buka pengaturan audio"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white dark:bg-[#1C1C1E] border border-black/8 dark:border-white/10 px-3.5 text-[13px] font-medium ios-accent-text shadow-xs hover:opacity-85 cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Pengaturan Audio</span>
          <span className="sm:hidden">Audio</span>
        </button>
      </header>

      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-[13px] text-[#8E8E93]">
          <Loader2 className="h-4 w-4 animate-spin" /> Memuat panggilan...
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto chat-scrollbar px-3.5 sm:px-6 pt-4 pb-24 md:pb-10 max-w-4xl w-full mx-auto space-y-6">
          <AgoraVoicePanel
            audioPrefs={audioPrefs}
            onOpenAudioSettings={onOpenAudioSettings}
          />

          <div className="rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            Panggilan kontak langsung di bawah menggunakan <strong>WebRTC peer-to-peer</strong> dengan pensinyalan WebSocket. Membutuhkan izin mikrofon/kamera browser; di jaringan NAT ketat mungkin memerlukan server TURN tambahan.
          </div>

          <section className="space-y-2">
            <h2 className="px-2 text-[12px] font-semibold text-[#6D6D72] dark:text-[#8E8E93] uppercase tracking-[0.04em]">
              Mulai Panggilan Baru
            </h2>
            {contacts.length === 0 ? (
              <p className="px-2 text-[13px] text-[#8E8E93]">Belum ada kontak lain yang terdaftar.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {contacts.map((c) => {
                  const isOnline = onlineSet.has(c.id);
                  return (
                    <div
                      key={c.id}
                      className="ios-grouped-card flex items-center justify-between gap-3 p-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={c.displayName} avatarUrl={c.avatarUrl} seed={c.uid} size="md" online={isOnline} />
                        <div className="min-w-0">
                          <div className="truncate text-[15px] font-medium text-[#000000] dark:text-white">{c.displayName}</div>
                          <div className={`text-[12px] ${isOnline ? 'text-[#34C759]' : 'text-[#8E8E93]'}`}>
                            {isOnline ? 'Online' : 'Offline'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onStartCall(c, 'voice')}
                          aria-label={`Panggilan suara ke ${c.displayName}`}
                          title="Panggilan suara"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full ios-accent-soft ios-accent-text hover:opacity-80 cursor-pointer"
                        >
                          <Phone className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(c, 'video')}
                          aria-label={`Panggilan video ke ${c.displayName}`}
                          title="Panggilan video"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full ios-accent-bg text-white hover:opacity-90 cursor-pointer"
                        >
                          <Video className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="px-2 text-[12px] font-semibold text-[#6D6D72] dark:text-[#8E8E93] uppercase tracking-[0.04em]">
              Riwayat Panggilan
            </h2>
            {calls.length === 0 ? (
              <div className="ios-grouped-card p-8 text-center text-[13px] text-[#8E8E93]">
                Belum ada riwayat panggilan suara atau video.
              </div>
            ) : (
              <div className="ios-grouped-card overflow-hidden divide-y divide-[#C6C6C8]/50 dark:divide-[#38383A]">
                {calls.map((call) => {
                  const missed = call.status === 'missed' || call.status === 'declined';
                  return (
                    <div
                      key={call.id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {call.partner ? (
                          <Avatar
                            name={call.partner.displayName}
                            avatarUrl={call.partner.avatarUrl}
                            seed={call.partner.uid}
                            size="md"
                          />
                        ) : (
                          <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#767680]/12 dark:bg-[#2C2C2E] text-[#8E8E93]">
                            <Phone className="h-4 w-4" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className={`truncate text-[15px] font-medium ${missed ? 'text-[#FF3B30]' : 'text-[#000000] dark:text-white'}`}>
                            {call.partner?.displayName || 'Kontak'}
                          </div>
                          <div className="flex items-center gap-1.5 text-[12px] text-[#8E8E93]">
                            {missed ? (
                              <PhoneMissed className="h-3 w-3 text-[#FF3B30]" />
                            ) : call.direction === 'outgoing' ? (
                              <ArrowUpRight className="h-3 w-3 text-[#34C759]" />
                            ) : (
                              <ArrowDownLeft className="h-3 w-3 ios-accent-text" />
                            )}
                            <span>{call.callType === 'video' ? 'Video' : 'Suara'}</span>
                            {call.durationSeconds > 0 && (
                              <>
                                <span>·</span>
                                <span className="font-mono tabular-nums">{formatCallDuration(call.durationSeconds)}</span>
                              </>
                            )}
                            <span>·</span>
                            <span className="font-mono tabular-nums">{formatRoomTimestamp(call.startedAt)}</span>
                          </div>
                        </div>
                      </div>
                      {call.partner && (
                        <button
                          type="button"
                          onClick={() => onStartCall(call.partner!, call.callType === 'video' ? 'video' : 'voice')}
                          aria-label={`Panggil ulang ${call.partner.displayName}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full ios-accent-soft ios-accent-text hover:opacity-80 cursor-pointer shrink-0"
                        >
                          {call.callType === 'video' ? <Video className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
