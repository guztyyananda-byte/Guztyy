import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Hash,
  KeyRound,
  Loader2,
  Megaphone,
  Plus,
  SendHorizontal,
  Users,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { CommunityDetailDTO, CommunitySummaryDTO } from '../types/chat';
import { formatMessageTime } from '../utils/chatLogic';

interface CommunitiesViewProps {
  onOpenRoom: (roomId: number) => void;
}

export function CommunitiesView({ onOpenRoom }: CommunitiesViewProps) {
  const [communities, setCommunities] = useState<CommunitySummaryDTO[]>([]);
  const [detail, setDetail] = useState<CommunityDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [announcementText, setAnnouncementText] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/communities');
      if (res.ok) {
        const data = (await res.json()) as { communities?: CommunitySummaryDTO[] };
        setCommunities(data.communities ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadDetail = useCallback(async (communityId: number) => {
    const res = await authFetch(`/api/communities/${communityId}`);
    if (res.ok) {
      const data = (await res.json()) as { community?: CommunityDetailDTO };
      setDetail(data.community ?? null);
    }
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    const res = await authFetch('/api/communities', {
      method: 'POST',
      body: JSON.stringify({ name: name.trim(), description: desc.trim() }),
    });
    if (res.ok) {
      const data = (await res.json()) as { community?: { id: number } };
      setName('');
      setDesc('');
      setCreateOpen(false);
      await loadList();
      if (data.community?.id) void loadDetail(data.community.id);
    }
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await authFetch('/api/communities/join', {
      method: 'POST',
      body: JSON.stringify({ inviteCode: inviteCode.trim() }),
    });
    const data = (await res.json()) as { community?: { id: number }; error?: string };
    if (!res.ok) {
      setError(data.error || 'Kode undangan tidak ditemukan.');
      return;
    }
    setInviteCode('');
    setJoinOpen(false);
    await loadList();
    if (data.community?.id) void loadDetail(data.community.id);
  };

  const handleJoinPublic = async (cmId: number) => {
    await authFetch(`/api/communities/${cmId}/join`, { method: 'POST' });
    await loadList();
    await loadDetail(cmId);
  };

  const handleSendAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !announcementText.trim()) return;
    const res = await authFetch(`/api/communities/${detail.id}/announcements`, {
      method: 'POST',
      body: JSON.stringify({ body: announcementText.trim() }),
    });
    if (res.ok) {
      setAnnouncementText('');
      await loadDetail(detail.id);
    }
  };

  const handleCopyCode = async (code: string) => {
    await navigator.clipboard.writeText(code).catch(() => undefined);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#F2F2F7] dark:bg-[#000000] overflow-hidden">
      <header className="ios-glass sticky top-0 z-10 flex items-center justify-between gap-3 px-4 sm:px-6 pt-3 pb-3 shrink-0">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.03em] text-[#000000] dark:text-white leading-none">
            Komunitas
          </h1>
          <p className="mt-1 text-[12px] text-[#8E8E93]">Kelompokkan beberapa ruang grup & pengumuman</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setJoinOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white dark:bg-[#1C1C1E] border border-black/8 dark:border-white/10 px-3 text-[13px] font-medium ios-accent-text hover:opacity-85 cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Gabung Kode</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full ios-accent-bg px-3.5 text-[13px] font-semibold text-white hover:opacity-90 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Buat
          </button>
        </div>
      </header>

      {error && (
        <div className="mx-4 mt-3 rounded-[12px] border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="underline cursor-pointer">Tutup</button>
        </div>
      )}

      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-[13px] text-[#8E8E93]">
          <Loader2 className="h-4 w-4 animate-spin" /> Memuat komunitas...
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <div className={`${detail ? 'hidden md:flex' : 'flex'} w-full md:w-80 flex-col border-r border-black/8 dark:border-white/10 bg-white dark:bg-[#1C1C1E] p-3 overflow-y-auto chat-scrollbar space-y-2`}>
            {communities.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <Users className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Belum ada komunitas</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Buat komunitas untuk menyatukan keluarga, klub hobi, atau teman sekelas.
                </p>
              </div>
            ) : (
              communities.map((cm) => (
                <button
                  key={cm.id}
                  type="button"
                  onClick={() => void loadDetail(cm.id)}
                  className={`w-full flex items-start gap-3 rounded-xl p-3 text-left transition-colors cursor-pointer ${
                    detail?.id === cm.id
                      ? 'bg-teal-50 dark:bg-teal-950/60'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400">
                    <Users className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">{cm.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {cm.memberCount} anggota · {cm.linkedRoomCount} grup
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className={`${detail ? 'flex' : 'hidden md:flex'} flex-1 flex-col min-w-0`}>
            {detail ? (
              <>
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setDetail(null)} className="md:hidden text-xs font-medium text-teal-700 cursor-pointer">
                        ← Kembali
                      </button>
                      <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-white">{detail.name}</h2>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{detail.description || 'Komunitas pribadi Obrol'}</p>
                  </div>
                  {detail.isMember && detail.inviteCode ? (
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(detail.inviteCode!)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-200 cursor-pointer shrink-0"
                    >
                      {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      {detail.inviteCode}
                    </button>
                  ) : !detail.isMember ? (
                    <button
                      type="button"
                      onClick={() => void handleJoinPublic(detail.id)}
                      className="h-8 rounded-lg bg-teal-700 px-3 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                    >
                      Gabung
                    </button>
                  ) : null}
                </div>

                <div className="flex-1 overflow-y-auto chat-scrollbar p-4 sm:p-6 space-y-6 max-w-3xl w-full mx-auto">
                  {/* Linked group chats */}
                  <section className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                      Grup Terkait ({detail.rooms.length})
                    </h3>
                    {detail.rooms.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Belum ada ruang grup yang ditautkan ke komunitas ini.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {detail.rooms.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => onOpenRoom(r.id)}
                            className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-left hover:border-teal-500 cursor-pointer"
                          >
                            <Hash className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium text-slate-900 dark:text-white">{r.name}</div>
                              <div className="text-[11px] text-slate-500 tabular-nums">{r.memberCount} anggota</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Announcements */}
                  <section className="space-y-2.5">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                      <Megaphone className="h-3.5 w-3.5" /> Pengumuman
                    </h3>
                    {detail.announcements.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
                        Belum ada pengumuman di komunitas ini.
                      </div>
                    ) : (
                      detail.announcements.map((a) => (
                        <div
                          key={a.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span className="font-semibold text-slate-700 dark:text-slate-200">{a.authorName}</span>
                            <span className="font-mono">{formatMessageTime(a.createdAt)}</span>
                          </div>
                          <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap">{a.body}</p>
                        </div>
                      ))
                    )}
                  </section>
                </div>

                {(detail.myRole === 'owner' || detail.myRole === 'admin') && (
                  <form
                    onSubmit={(e) => void handleSendAnnouncement(e)}
                    className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center gap-2"
                  >
                    <input
                      value={announcementText}
                      onChange={(e) => setAnnouncementText(e.target.value)}
                      placeholder="Tulis pengumuman untuk semua anggota komunitas..."
                      className="flex-1 h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!announcementText.trim()}
                      className="inline-flex h-10 items-center justify-center rounded-xl bg-teal-700 px-4 text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                    >
                      <SendHorizontal className="h-4 w-4" />
                    </button>
                  </form>
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-500">
                <Users className="h-8 w-8 mb-2 opacity-40" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Pilih komunitas</p>
                <p className="text-xs mt-1">Lihat pengumuman penting dan grup yang tergabung di dalamnya.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 animate-fade-in">
          <form onSubmit={(e) => void handleCreate(e)} className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-3.5 animate-modal-in">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Buat Komunitas</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1 text-slate-400 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama komunitas" className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white focus:outline-none" />
            <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Deskripsi komunitas..." className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none resize-none" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">Batal</button>
              <button type="submit" className="h-9 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white cursor-pointer">Buat</button>
            </div>
          </form>
        </div>
      )}

      {joinOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 animate-fade-in">
          <form onSubmit={(e) => void handleJoinByCode(e)} className="w-full max-w-xs rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-3.5 animate-modal-in">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Gabung Komunitas</h2>
              <button type="button" onClick={() => setJoinOpen(false)} className="p-1 text-slate-400 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <input required value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} placeholder="Kode undangan" className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-mono uppercase tracking-wider text-slate-900 dark:text-white focus:outline-none" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setJoinOpen(false)} className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">Batal</button>
              <button type="submit" className="h-9 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white cursor-pointer">Gabung</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
