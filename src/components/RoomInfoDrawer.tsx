import { useEffect, useState } from 'react';
import {
  Archive,
  Bell,
  BellOff,
  Check,
  Clock,
  Copy,
  Download,
  Hash,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Pin,
  Settings2,
  Shield,
  Star,
  UserMinus,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { RoomMember, RoomSummary } from '../types/chat';
import {
  formatDisappearingLabel,
  formatFileSize,
  formatMessageTime,
  type ChatMessage,
} from '../utils/chatLogic';
import { Avatar } from './Avatar';

interface RoomInfoDrawerProps {
  room: RoomSummary;
  currentUserId: number;
  members: RoomMember[];
  messages: ChatMessage[];
  pinnedMessages: ChatMessage[];
  onlineUserIds: number[];
  onClose: () => void;
  onEditRoom: () => void;
  onStartDm: (targetUserId: number) => void;
  onJumpToMessage: (messageId: number) => void;
  onUnpinMessage: (messageId: number) => void;
  onUpdatePrefs: (patch: Partial<{ isPinned: boolean; isMuted: boolean; isArchived: boolean; isFavorite: boolean; isLocked: boolean }>) => void;
  onUpdateSettings: (patch: Partial<{ adminOnly: boolean; disappearingSeconds: number | null }>) => void;
  onMembersChanged: (members: RoomMember[]) => void;
}

export function RoomInfoDrawer({
  room,
  currentUserId,
  members,
  messages,
  pinnedMessages,
  onlineUserIds,
  onClose,
  onEditRoom,
  onStartDm,
  onJumpToMessage,
  onUnpinMessage,
  onUpdatePrefs,
  onUpdateSettings,
  onMembersChanged,
}: RoomInfoDrawerProps) {
  const [tab, setTab] = useState<'info' | 'media' | 'starred'>('info');
  const [copied, setCopied] = useState(false);
  const [starred, setStarred] = useState<Array<{ id: number; body: string; senderName: string; createdAt: string }>>([]);

  const onlineSet = new Set(onlineUserIds);
  const isOwner = !room.isDirect && !room.isSelfChat && room.createdById === currentUserId;
  const mediaItems = messages.filter((m) => Boolean(m.attachment));

  useEffect(() => {
    if (tab !== 'starred') return;
    void (async () => {
      const res = await authFetch(`/api/starred?roomId=${room.id}`);
      if (res.ok) {
        const data = (await res.json()) as { items?: typeof starred };
        setStarred(data.items ?? []);
      }
    })();
  }, [tab, room.id]);

  const handleCopyInvite = async () => {
    if (!room.inviteCode) return;
    await navigator.clipboard.writeText(room.inviteCode).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleExportTxt = async () => {
    const res = await authFetch(`/api/rooms/${room.id}/export`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `obrol-${room.slug}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleToggleAdmin = async (member: RoomMember) => {
    const nextRole = member.role === 'admin' ? 'member' : 'admin';
    const res = await authFetch(`/api/rooms/${room.id}/members/${member.id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role: nextRole }),
    });
    if (res.ok) {
      const data = (await res.json()) as { members: RoomMember[] };
      onMembersChanged(data.members);
    }
  };

  const handleRemoveMember = async (memberId: number) => {
    const res = await authFetch(`/api/rooms/${room.id}/members/${memberId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      const data = (await res.json()) as { members: RoomMember[] };
      onMembersChanged(data.members);
    }
  };

  return (
    <aside
      aria-label="Informasi ruang obrolan"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-xs flex-col border-l border-black/8 dark:border-white/10 bg-[#F2F2F7]/95 dark:bg-[#000000]/95 backdrop-blur-xl shadow-2xl lg:static lg:w-76 xl:w-80 lg:shadow-none animate-drawer-in"
    >
      <div className="ios-glass flex h-16 items-center justify-between px-4 shrink-0">
        <h2 className="text-[16px] font-semibold text-[#000000] dark:text-white">Info Obrolan</h2>
        <button type="button" onClick={onClose} aria-label="Tutup panel info" className="rounded-full p-1.5 text-[#8E8E93] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Sub tabs */}
      <div className="flex border-b border-black/8 dark:border-white/10 px-2 pt-1.5 gap-1 shrink-0 bg-white/60 dark:bg-[#1C1C1E]/60">
        {(
          [
            { key: 'info', label: 'Info' },
            { key: 'media', label: `Media (${mediaItems.length})` },
            { key: 'starred', label: 'Bintang' },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`flex-1 pb-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              tab === t.key
                ? 'border-teal-700 text-teal-700 dark:text-teal-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto chat-scrollbar p-4 space-y-5">
        {tab === 'info' ? (
          <>
            <div>
              <div className="flex items-center gap-2.5">
                {room.isDirect && room.dmPartner ? (
                  <Avatar name={room.dmPartner.displayName} avatarUrl={room.dmPartner.avatarUrl} seed={room.dmPartner.uid} size="lg" online={onlineSet.has(room.dmPartner.id)} />
                ) : (
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400">
                    {room.isPrivate ? <Lock className="h-4 w-4" /> : <Hash className="h-4 w-4" />}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">{room.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {room.isSelfChat ? 'Catatan Pribadi' : room.isDirect ? 'Obrolan Pribadi' : room.isPrivate ? 'Grup Privat' : 'Grup Publik'}
                  </div>
                </div>
              </div>
              {room.description && <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{room.description}</p>}

              {/* Quick action toggles */}
              <div className="mt-3 grid grid-cols-5 gap-1">
                {[
                  { active: room.isPinned, icon: Pin, label: 'Semat', onClick: () => onUpdatePrefs({ isPinned: !room.isPinned }) },
                  { active: room.isFavorite, icon: Star, label: 'Favorit', onClick: () => onUpdatePrefs({ isFavorite: !room.isFavorite }) },
                  { active: room.isMuted, icon: room.isMuted ? BellOff : Bell, label: 'Bisukan', onClick: () => onUpdatePrefs({ isMuted: !room.isMuted }) },
                  { active: room.isArchived, icon: Archive, label: 'Arsip', onClick: () => onUpdatePrefs({ isArchived: !room.isArchived }) },
                  { active: room.isLocked, icon: Lock, label: 'Kunci', onClick: () => onUpdatePrefs({ isLocked: !room.isLocked }) },
                ].map((act) => (
                  <button
                    key={act.label}
                    type="button"
                    onClick={act.onClick}
                    className={`flex flex-col items-center gap-1 rounded-xl border py-2 text-[10px] font-medium transition-colors cursor-pointer ${
                      act.active
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <act.icon className="h-3.5 w-3.5" />
                    {act.label}
                  </button>
                ))}
              </div>

              <div className="mt-3 flex gap-2">
                {isOwner && (
                  <button
                    type="button"
                    onClick={onEditRoom}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    <Settings2 className="h-3.5 w-3.5" /> Kelola
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleExportTxt()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> Ekspor .txt
                </button>
              </div>
            </div>

            {/* Disappearing + Admin only */}
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
                  <Clock className="h-3.5 w-3.5 text-teal-700" /> Pesan Sementara
                </span>
                {isOwner || room.isDirect || room.isSelfChat ? (
                  <select
                    value={room.disappearingSeconds ?? 0}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      onUpdateSettings({ disappearingSeconds: v === 0 ? null : v });
                    }}
                    className="h-7 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[11px] text-slate-900 dark:text-white"
                  >
                    <option value={0}>Mati</option>
                    <option value={86400}>24 jam</option>
                    <option value={604800}>7 hari</option>
                    <option value={7776000}>90 hari</option>
                  </select>
                ) : (
                  <span className="text-slate-500">{formatDisappearingLabel(room.disappearingSeconds)}</span>
                )}
              </div>

              {isOwner && (
                <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
                  <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
                    <Shield className="h-3.5 w-3.5 text-teal-700" /> Hanya admin kirim pesan
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(room.adminOnly)}
                    onChange={(e) => onUpdateSettings({ adminOnly: e.target.checked })}
                    className="h-4 w-4 accent-teal-700"
                  />
                </label>
              )}
            </div>

            {!room.isDirect && !room.isSelfChat && room.inviteCode && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">Kode Undangan</div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2">
                  <span className="font-mono text-sm font-semibold tracking-wider text-slate-900 dark:text-white">{room.inviteCode}</span>
                  <button type="button" onClick={() => void handleCopyInvite()} className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 cursor-pointer">
                    {copied ? <><Check className="h-3.5 w-3.5" /> Disalin</> : <><Copy className="h-3.5 w-3.5" /> Salin</>}
                  </button>
                </div>
              </div>
            )}

            {/* Pinned */}
            {pinnedMessages.length > 0 && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <Pin className="h-3.5 w-3.5 text-teal-700" /> Disematkan ({pinnedMessages.length})
                </div>
                {pinnedMessages.map((pm) => (
                  <div key={pm.id} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 p-2.5 text-xs">
                    <button type="button" onClick={() => onJumpToMessage(pm.id)} className="block w-full text-left text-slate-700 dark:text-slate-200 line-clamp-2 cursor-pointer">
                      {pm.body || 'Lampiran'}
                    </button>
                    <button type="button" onClick={() => onUnpinMessage(pm.id)} className="mt-1 text-[10px] text-slate-400 hover:text-red-500 cursor-pointer">
                      Lepas sematan
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Members */}
            {!room.isSelfChat && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-3">
                  Anggota ({members.length})
                </div>
                <ul className="space-y-2.5">
                  {members.map((m) => {
                    const isSelf = m.id === currentUserId;
                    return (
                      <li key={m.id} className="flex items-center gap-2.5">
                        <Avatar name={m.displayName} avatarUrl={m.avatarUrl} seed={m.uid} size="sm" online={onlineSet.has(m.id)} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                            {m.displayName}{isSelf ? ' (Anda)' : ''}
                          </div>
                          <div className="text-[10px] text-slate-400 capitalize">
                            {m.role === 'owner' ? 'Pemilik' : m.role === 'admin' ? 'Admin' : 'Anggota'}
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {!isSelf && !room.isDirect && (
                            <button type="button" onClick={() => onStartDm(m.id)} title="Pesan pribadi" className="p-1.5 text-slate-400 hover:text-teal-700 cursor-pointer">
                              <MessageCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {isOwner && !isSelf && m.role !== 'owner' && (
                            <>
                              <button type="button" onClick={() => void handleToggleAdmin(m)} title={m.role === 'admin' ? 'Turunkan admin' : 'Jadikan admin'} className="p-1.5 text-slate-400 hover:text-sky-600 cursor-pointer">
                                <Shield className="h-3.5 w-3.5" />
                              </button>
                              <button type="button" onClick={() => void handleRemoveMember(m.id)} title="Keluarkan" className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer">
                                <UserMinus className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        ) : tab === 'media' ? (
          mediaItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              <ImageIcon className="h-6 w-6 mx-auto mb-1 opacity-50" />
              Belum ada media atau file di ruang ini.
            </div>
          ) : (
            <div className="space-y-2">
              {mediaItems.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onJumpToMessage(m.id)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <div className="truncate text-xs font-medium text-slate-900 dark:text-white">{m.attachment!.name}</div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                    {formatFileSize(m.attachment!.size)} · {formatMessageTime(m.createdAt)}
                  </div>
                </button>
              ))}
            </div>
          )
        ) : starred.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            <Star className="h-6 w-6 mx-auto mb-1 opacity-50" />
            Belum ada pesan berbintang di ruang ini.
          </div>
        ) : (
          <div className="space-y-2">
            {starred.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onJumpToMessage(s.id)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">{s.senderName}</span>
                  <span>{formatMessageTime(s.createdAt)}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{s.body || 'Lampiran'}</p>
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
