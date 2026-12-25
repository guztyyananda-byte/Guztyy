import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Eye,
  Heart,
  ImagePlus,
  Loader2,
  Megaphone,
  PlaySquare,
  Plus,
  Search,
  SendHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { authFetch } from '../lib/firebase';
import type { ChannelPostDTO, ChannelSummaryDTO, StatusUpdateDTO, UserProfile } from '../types/chat';
import {
  MAX_ATTACHMENT_BYTES,
  STATUS_BG_COLORS,
  formatMessageTime,
  formatRemainingTime,
  isImageMime,
} from '../utils/chatLogic';
import { Avatar } from './Avatar';
import { ShortsPlayer } from './ShortsPlayer';

interface UpdatesViewProps {
  user: UserProfile;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

function StatusMediaImage({ statusId, alt }: { statusId: number; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    void (async () => {
      const res = await authFetch(`/api/status/${statusId}/media`);
      if (!res.ok || !active) return;
      objUrl = URL.createObjectURL(await res.blob());
      setUrl(objUrl);
    })();
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [statusId]);
  if (!url) return <div className="h-56 w-full flex items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-white/70" /></div>;
  return <img src={url} alt={alt} className="max-h-[58vh] w-full rounded-xl object-contain" />;
}

export function UpdatesView({ user }: UpdatesViewProps) {
  const { t } = useLanguage();
  const [subTab, setSubTab] = useState<'status' | 'shorts' | 'channels'>('status');
  const [statuses, setStatuses] = useState<StatusUpdateDTO[]>([]);
  const [channels, setChannels] = useState<ChannelSummaryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Status composer
  const [composeOpen, setComposeOpen] = useState(false);
  const [statusType, setStatusType] = useState<'text' | 'image'>('text');
  const [statusText, setStatusText] = useState('');
  const [statusColor, setStatusColor] = useState(STATUS_BG_COLORS[0]);
  const [statusImageFile, setStatusImageFile] = useState<File | null>(null);
  const [postingStatus, setPostingStatus] = useState(false);
  const [viewingStatus, setViewingStatus] = useState<StatusUpdateDTO | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Channels state
  const [channelQuery, setChannelQuery] = useState('');
  const [selectedChannel, setSelectedChannel] = useState<ChannelSummaryDTO | null>(null);
  const [channelPosts, setChannelPosts] = useState<ChannelPostDTO[]>([]);
  const [newChannelOpen, setNewChannelOpen] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelDesc, setNewChannelDesc] = useState('');
  const [newPostBody, setNewPostBody] = useState('');

  const loadAll = useCallback(async (q = '') => {
    setLoading(true);
    setError(null);
    try {
      const [sRes, cRes] = await Promise.all([
        authFetch('/api/status'),
        authFetch(`/api/channels${q ? `?q=${encodeURIComponent(q)}` : ''}`),
      ]);
      if (sRes.ok) {
        const sData = (await sRes.json()) as { statuses?: StatusUpdateDTO[] };
        setStatuses(sData.statuses ?? []);
      }
      if (cRes.ok) {
        const cData = (await cRes.json()) as { channels?: ChannelSummaryDTO[] };
        setChannels(cData.channels ?? []);
      }
    } catch {
      setError('Gagal memuat pembaruan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const loadChannelPosts = useCallback(async (channelId: number) => {
    const res = await authFetch(`/api/channels/${channelId}/posts`);
    if (res.ok) {
      const data = (await res.json()) as { posts?: ChannelPostDTO[] };
      setChannelPosts(data.posts ?? []);
    }
  }, []);

  const handleSelectChannel = (ch: ChannelSummaryDTO) => {
    setSelectedChannel(ch);
    void loadChannelPosts(ch.id);
  };

  const handleCreateStatus = async (e: FormEvent) => {
    e.preventDefault();
    setPostingStatus(true);
    setError(null);
    try {
      let payload: Record<string, unknown> = {
        type: statusType,
        body: statusText.trim(),
        bgColor: statusColor,
      };
      if (statusType === 'image') {
        if (!statusImageFile) {
          setError('Pilih gambar terlebih dahulu.');
          return;
        }
        payload = {
          ...payload,
          mediaMime: statusImageFile.type,
          base64Data: await fileToBase64(statusImageFile),
        };
      }
      const res = await authFetch('/api/status', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Gagal membuat status.');
        return;
      }
      setStatusText('');
      setStatusImageFile(null);
      setComposeOpen(false);
      await loadAll(channelQuery);
    } finally {
      setPostingStatus(false);
    }
  };

  const handleOpenStatus = async (st: StatusUpdateDTO) => {
    setViewingStatus(st);
    if (st.userId !== user.id) {
      await authFetch(`/api/status/${st.id}/view`, { method: 'POST' });
      setStatuses((prev) =>
        prev.map((x) => (x.id === st.id ? { ...x, viewedByMe: true } : x)),
      );
    }
  };

  const handleReactStatus = async (statusId: number, emoji: string) => {
    await authFetch(`/api/status/${statusId}/react`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
    await loadAll(channelQuery);
    setViewingStatus((cur) => (cur && cur.id === statusId ? { ...cur, myReaction: emoji } : cur));
  };

  const handleDeleteStatus = async (statusId: number) => {
    await authFetch(`/api/status/${statusId}`, { method: 'DELETE' });
    setViewingStatus(null);
    await loadAll(channelQuery);
  };

  const handleCreateChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (newChannelName.trim().length < 2) return;
    const res = await authFetch('/api/channels', {
      method: 'POST',
      body: JSON.stringify({ name: newChannelName.trim(), description: newChannelDesc.trim() }),
    });
    if (res.ok) {
      setNewChannelName('');
      setNewChannelDesc('');
      setNewChannelOpen(false);
      await loadAll(channelQuery);
    }
  };

  const handleToggleFollow = async (ch: ChannelSummaryDTO) => {
    const res = await authFetch(`/api/channels/${ch.id}/follow`, { method: 'POST' });
    if (res.ok) {
      const data = (await res.json()) as { isFollowing?: boolean };
      const next = Boolean(data.isFollowing);
      setChannels((prev) =>
        prev.map((item) =>
          item.id === ch.id
            ? {
                ...item,
                isFollowing: next,
                followerCount: Math.max(0, item.followerCount + (next ? 1 : -1)),
              }
            : item,
        ),
      );
      if (selectedChannel?.id === ch.id) {
        setSelectedChannel({ ...ch, isFollowing: next });
      }
    }
  };

  const handleSendChannelPost = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedChannel || !newPostBody.trim()) return;
    const res = await authFetch(`/api/channels/${selectedChannel.id}/posts`, {
      method: 'POST',
      body: JSON.stringify({ body: newPostBody.trim() }),
    });
    if (res.ok) {
      setNewPostBody('');
      await loadChannelPosts(selectedChannel.id);
    }
  };

  const handleReactChannelPost = async (postId: number, emoji: string) => {
    if (!selectedChannel) return;
    await authFetch(`/api/channel-posts/${postId}/react`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
    await loadChannelPosts(selectedChannel.id);
  };

  const myStatuses = statuses.filter((s) => s.userId === user.id);
  const otherStatuses = statuses.filter((s) => s.userId !== user.id);

  return (
    <div className="flex h-full w-full flex-col bg-[#F2F2F7] dark:bg-[#000000] overflow-hidden">
      <header className="ios-glass sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 pt-3 pb-3 shrink-0">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.03em] text-[#000000] dark:text-white leading-none">
            {t('updates.title')}
          </h1>
          <p className="mt-1 text-[12px] text-[#8E8E93]">{t('updates.subtitle')}</p>
        </div>
        <div className="flex items-center gap-0.5 rounded-[9px] bg-[#767680]/12 dark:bg-[#2C2C2E] p-0.5">
          <button
            type="button"
            onClick={() => {
              setSubTab('status');
              setSelectedChannel(null);
            }}
            className={`h-8 rounded-[7px] px-3 text-[13px] font-medium transition-all cursor-pointer ${
              subTab === 'status'
                ? 'bg-white dark:bg-[#636366] text-[#000000] dark:text-white shadow-[0_1px_3px_rgba(0,0,0,0.14)]'
                : 'text-[#6D6D72] dark:text-[#AEAEB2]'
            }`}
          >
            {t('updates.statusTab')} ({statuses.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('shorts');
              setSelectedChannel(null);
            }}
            className={`h-8 inline-flex items-center gap-1 rounded-[7px] px-3 text-[13px] font-medium transition-all cursor-pointer ${
              subTab === 'shorts'
                ? 'bg-white dark:bg-[#636366] text-[#000000] dark:text-white shadow-[0_1px_3px_rgba(0,0,0,0.14)]'
                : 'text-[#6D6D72] dark:text-[#AEAEB2]'
            }`}
          >
            <PlaySquare className="h-3.5 w-3.5 text-[#FF3B30]" />
            {t('updates.shortsTab')}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('channels')}
            className={`h-8 rounded-[7px] px-3 text-[13px] font-medium transition-all cursor-pointer ${
              subTab === 'channels'
                ? 'bg-white dark:bg-[#636366] text-[#000000] dark:text-white shadow-[0_1px_3px_rgba(0,0,0,0.14)]'
                : 'text-[#6D6D72] dark:text-[#AEAEB2]'
            }`}
          >
            {t('updates.channelsTab')} ({channels.length})
          </button>
        </div>
      </header>

      {error && (
        <div className="mx-4 mt-3 rounded-[12px] border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="underline cursor-pointer">Tutup</button>
        </div>
      )}

      {subTab === 'shorts' ? (
        <ShortsPlayer />
      ) : loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-[13px] text-[#8E8E93]">
          <Loader2 className="h-4 w-4 animate-spin" /> Memuat pembaruan...
        </div>
      ) : subTab === 'status' ? (
        <div className="flex-1 overflow-y-auto chat-scrollbar px-3.5 sm:px-6 pt-4 pb-24 md:pb-10 max-w-4xl w-full mx-auto space-y-6">
          {/* My status card */}
          <section className="ios-grouped-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="relative">
                <Avatar name={user.displayName} avatarUrl={user.avatarUrl} seed={user.uid} size="lg" />
                <span className="absolute -bottom-0.5 -right-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full ios-accent-bg text-white ring-2 ring-white dark:ring-[#1C1C1E]">
                  <Plus className="h-3 w-3" />
                </span>
              </div>
              <div>
                <h2 className="text-[15px] font-semibold text-[#000000] dark:text-white">Status Saya</h2>
                <p className="text-[12px] text-[#8E8E93]">
                  {myStatuses.length > 0
                    ? `${myStatuses.length} pembaruan aktif · otomatis hilang dalam 24 jam`
                    : 'Bagikan momen singkat teks atau foto'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full ios-accent-bg px-4 text-[13px] font-semibold text-white hover:opacity-90 cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" /> Tambah Status
            </button>
          </section>

          {myStatuses.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                Status Anda
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {myStatuses.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => void handleOpenStatus(st)}
                    style={{ backgroundColor: st.type === 'text' ? st.bgColor : '#0f172a' }}
                    className="rounded-2xl p-4 h-36 flex flex-col justify-between text-left text-white shadow-sm hover:opacity-95 transition-opacity cursor-pointer"
                  >
                    <p className="text-sm font-medium line-clamp-3">
                      {st.body || (st.hasMedia ? 'Status Foto' : '')}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-white/80">
                      <span className="inline-flex items-center gap-1">
                        <Eye className="h-3 w-3" /> {st.viewCount}
                      </span>
                      <span>{formatRemainingTime(st.expiresAt)}</span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2.5">
            <h3 className="px-1 text-[12px] font-semibold text-[#6D6D72] dark:text-[#8E8E93] uppercase tracking-[0.04em]">
              Pembaruan Kontak
            </h3>
            {otherStatuses.length === 0 ? (
              <div className="ios-grouped-card p-8 text-center text-[13px] text-[#8E8E93]">
                Belum ada status aktif dari pengguna lain dalam 24 jam terakhir.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {otherStatuses.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => void handleOpenStatus(st)}
                    className={`ios-grouped-card p-3.5 text-left hover:scale-[1.01] transition-all cursor-pointer space-y-3 ${
                      st.viewedByMe ? '' : 'border-2 border-[var(--ios-accent)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar name={st.author.displayName} avatarUrl={st.author.avatarUrl} seed={st.author.uid} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-[#000000] dark:text-white">
                          {st.author.displayName}
                        </div>
                        <div className="text-[11px] text-[#8E8E93]">{formatRemainingTime(st.expiresAt)}</div>
                      </div>
                    </div>
                    <div
                      style={{ backgroundColor: st.type === 'text' ? st.bgColor : '#0f172a' }}
                      className="rounded-[12px] p-3 h-24 flex items-center justify-center text-center text-[13px] font-medium text-white line-clamp-3 shadow-inner"
                    >
                      {st.body || 'Lihat Foto'}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Quick promo card for Shorts inside Status feed */}
          <section className="ios-grouped-card p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#FF3B30]/12 text-[#FF3B30]">
                <PlaySquare className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-[14px] font-semibold text-[#000000] dark:text-white truncate">
                  Tonton YouTube Shorts Langsung di Sini
                </div>
                <div className="text-[12px] text-[#8E8E93] truncate">
                  Video vertikal pilihan & tempel link youtube.com tanpa keluar aplikasi
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('shorts')}
              className="h-8 rounded-full ios-accent-bg px-3.5 text-[12px] font-semibold text-white hover:opacity-90 shrink-0 cursor-pointer"
            >
              Tonton
            </button>
          </section>
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Channels list */}
          <div className={`${selectedChannel ? 'hidden md:flex' : 'flex'} w-full md:w-80 flex-col border-r border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#1C1C1E]`}>
            <div className="p-3 border-b border-black/[0.06] dark:border-white/[0.08] space-y-2">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={channelQuery}
                    onChange={(e) => {
                      setChannelQuery(e.target.value);
                      void loadAll(e.target.value);
                    }}
                    placeholder="Cari saluran..."
                    className="w-full h-9 rounded-[10px] bg-[#767680]/12 dark:bg-[#2C2C2E] pl-8 pr-3 text-[13px] text-[#000000] dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 ios-accent-ring"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setNewChannelOpen(true)}
                  title="Buat saluran baru"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full ios-accent-bg text-white hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto chat-scrollbar p-2 pb-24 md:pb-4 space-y-1">
              {channels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSelectChannel(ch)}
                  className={`w-full flex items-start gap-3 rounded-[12px] px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    selectedChannel?.id === ch.id
                      ? 'ios-accent-soft'
                      : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] ios-accent-soft ios-accent-text">
                    <Megaphone className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[14px] font-semibold text-[#000000] dark:text-white">{ch.name}</span>
                      <span className="text-[11px] text-[#8E8E93] tabular-nums shrink-0">{ch.followerCount}</span>
                    </div>
                    <p className="truncate text-[12px] text-[#8E8E93] mt-0.5">
                      {ch.lastPost?.body || ch.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Channel feed */}
          <div className={`${selectedChannel ? 'flex' : 'hidden md:flex'} flex-1 flex-col min-w-0 bg-[#F2F2F7] dark:bg-[#000000]`}>
            {selectedChannel ? (
              <>
                <div className="flex items-center justify-between gap-3 border-b border-black/[0.08] dark:border-white/[0.1] bg-white/90 dark:bg-[#1C1C1E]/90 backdrop-blur-md px-4 py-3 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedChannel(null)}
                        className="md:hidden text-[13px] font-medium ios-accent-text cursor-pointer"
                      >
                        ← Kembali
                      </button>
                      <h2 className="truncate text-[15px] font-semibold text-[#000000] dark:text-white">
                        {selectedChannel.name}
                      </h2>
                    </div>
                    <p className="text-[11px] text-[#8E8E93] truncate">
                      <Users className="inline h-3 w-3 mr-1" />
                      {selectedChannel.followerCount} pengikut · {selectedChannel.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleFollow(selectedChannel)}
                    className={`h-8 rounded-full px-3.5 text-[12px] font-semibold transition-colors shrink-0 cursor-pointer ${
                      selectedChannel.isFollowing
                        ? 'bg-[#767680]/12 dark:bg-[#2C2C2E] text-[#000000] dark:text-white'
                        : 'ios-accent-bg text-white hover:opacity-90'
                    }`}
                  >
                    {selectedChannel.isFollowing ? (
                      <span className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5" /> Mengikuti</span>
                    ) : (
                      'Ikuti'
                    )}
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto chat-scrollbar p-4 sm:p-6 pb-24 md:pb-6 space-y-3 max-w-3xl w-full mx-auto">
                  {channelPosts.length === 0 ? (
                    <div className="ios-grouped-card p-8 text-center text-[13px] text-[#8E8E93]">
                      Belum ada pembaruan di saluran ini.
                    </div>
                  ) : (
                    channelPosts.map((post) => (
                      <article
                        key={post.id}
                        className="ios-grouped-card p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between text-[11px] text-[#8E8E93]">
                          <span className="font-semibold text-[#000000] dark:text-white">{post.authorName}</span>
                          <span className="font-mono tabular-nums">{formatMessageTime(post.createdAt)}</span>
                        </div>
                        <p className="text-[14px] text-[#000000] dark:text-white/95 whitespace-pre-wrap leading-relaxed">
                          {post.body}
                        </p>
                        <div className="flex items-center gap-1.5 pt-1">
                          {['👍', '❤️', '🔥'].map((em) => {
                            const found = post.reactions.find((r) => r.emoji === em);
                            return (
                              <button
                                key={em}
                                type="button"
                                onClick={() => void handleReactChannelPost(post.id, em)}
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] cursor-pointer transition-colors ${
                                  found?.reactedByMe
                                    ? 'ios-accent-soft ios-accent-text font-semibold'
                                    : 'bg-[#767680]/10 dark:bg-[#2C2C2E] text-[#6D6D72] dark:text-[#AEAEB2]'
                                }`}
                              >
                                {em} {found ? found.count : ''}
                              </button>
                            );
                          })}
                        </div>
                      </article>
                    ))
                  )}
                </div>

                {selectedChannel.createdById === user.id && (
                  <form
                    onSubmit={(e) => void handleSendChannelPost(e)}
                    className="border-t border-black/[0.08] dark:border-white/[0.1] bg-white/90 dark:bg-[#1C1C1E]/90 backdrop-blur-md p-3 flex items-center gap-2"
                  >
                    <input
                      value={newPostBody}
                      onChange={(e) => setNewPostBody(e.target.value)}
                      placeholder="Kirim pembaruan ke semua pengikut saluran..."
                      className="flex-1 h-10 rounded-full bg-[#767680]/12 dark:bg-[#2C2C2E] px-4 text-[14px] text-[#000000] dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 ios-accent-ring"
                    />
                    <button
                      type="submit"
                      disabled={!newPostBody.trim()}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full ios-accent-bg text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      <SendHorizontal className="h-4 w-4" />
                    </button>
                  </form>
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-500">
                <Megaphone className="h-8 w-8 mb-2 opacity-40" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Pilih saluran</p>
                <p className="text-xs mt-1">Ikuti saluran publik atau buat saluran Anda sendiri.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Status Modal */}
      {composeOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-fade-in">
          <form
            onSubmit={(e) => void handleCreateStatus(e)}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4 animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Buat Status Baru</h2>
              <button type="button" onClick={() => setComposeOpen(false)} className="rounded-lg p-1 text-slate-400 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStatusType('text')}
                className={`flex-1 h-9 rounded-lg text-xs font-medium border cursor-pointer ${
                  statusType === 'text' ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Teks
              </button>
              <button
                type="button"
                onClick={() => setStatusType('image')}
                className={`flex-1 h-9 rounded-lg text-xs font-medium border cursor-pointer ${
                  statusType === 'image' ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Gambar
              </button>
            </div>

            {statusType === 'text' ? (
              <>
                <div style={{ backgroundColor: statusColor }} className="rounded-2xl p-4">
                  <textarea
                    rows={4}
                    required
                    maxLength={400}
                    value={statusText}
                    onChange={(e) => setStatusText(e.target.value)}
                    placeholder="Bagikan cerita atau kabar hari ini..."
                    className="w-full bg-transparent text-center text-base font-medium text-white placeholder:text-white/70 focus:outline-none resize-none"
                  />
                </div>
                <div className="flex items-center justify-center gap-2">
                  {STATUS_BG_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setStatusColor(c)}
                      style={{ backgroundColor: c }}
                      aria-label={`Pilih warna ${c}`}
                      className={`h-6 w-6 rounded-full cursor-pointer transition-transform ${
                        statusColor === c ? 'ring-2 ring-offset-2 ring-teal-700 scale-110' : ''
                      }`}
                    />
                  ))}
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    if (!isImageMime(f.type) || f.size > MAX_ATTACHMENT_BYTES) {
                      setError('Gunakan PNG/JPG/WebP/GIF maksimal 2,5 MB.');
                      return;
                    }
                    setStatusImageFile(f);
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full h-32 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-1 text-xs text-slate-500 hover:border-teal-600 cursor-pointer"
                >
                  <ImagePlus className="h-6 w-6 text-teal-700" />
                  <span>{statusImageFile ? statusImageFile.name : 'Pilih foto (maks. 2,5 MB)'}</span>
                </button>
                <input
                  value={statusText}
                  onChange={(e) => setStatusText(e.target.value)}
                  placeholder="Tambah keterangan foto (opsional)..."
                  className="w-full h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-white focus:outline-none"
                />
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setComposeOpen(false)} className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                Batal
              </button>
              <button
                type="submit"
                disabled={postingStatus}
                className="h-9 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                {postingStatus ? 'Mengunggah...' : 'Bagikan Status'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Status Viewer */}
      {viewingStatus && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/92 backdrop-blur-md p-4 animate-fade-in"
          onClick={() => setViewingStatus(null)}
        >
          <div
            style={{ backgroundColor: viewingStatus.type === 'text' ? viewingStatus.bgColor : '#0f172a' }}
            className="w-full max-w-md rounded-2xl p-6 text-white shadow-2xl space-y-5 animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Avatar name={viewingStatus.author.displayName} avatarUrl={viewingStatus.author.avatarUrl} seed={viewingStatus.author.uid} size="sm" />
                <div>
                  <div className="text-xs font-semibold">{viewingStatus.author.displayName}</div>
                  <div className="text-[10px] text-white/75">{formatRemainingTime(viewingStatus.expiresAt)}</div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {viewingStatus.userId === user.id && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteStatus(viewingStatus.id)}
                    aria-label="Hapus status"
                    className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewingStatus(null)}
                  aria-label="Tutup status"
                  className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {viewingStatus.hasMedia && <StatusMediaImage statusId={viewingStatus.id} alt={viewingStatus.body || 'Status foto'} />}
            {viewingStatus.body && (
              <p className="text-center text-lg font-medium leading-relaxed whitespace-pre-wrap py-6">
                {viewingStatus.body}
              </p>
            )}

            <div className="flex items-center justify-between border-t border-white/20 pt-3">
              {viewingStatus.userId === user.id ? (
                <div className="text-xs text-white/85 flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5" /> Dilihat oleh {viewingStatus.viewCount} orang
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  {['❤️', '😂', '👏', '🔥'].map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => void handleReactStatus(viewingStatus.id, em)}
                      className={`h-8 w-8 rounded-full text-sm transition-transform hover:scale-110 cursor-pointer ${
                        viewingStatus.myReaction === em ? 'bg-white/30' : 'bg-white/10'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
              <Heart className="h-4 w-4 text-white/60" />
            </div>
          </div>
        </div>
      )}

      {/* Create Channel Modal */}
      {newChannelOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 animate-fade-in">
          <form
            onSubmit={(e) => void handleCreateChannel(e)}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-3.5 animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Buat Saluran Baru</h2>
              <button type="button" onClick={() => setNewChannelOpen(false)} className="rounded-lg p-1 text-slate-400 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              required
              value={newChannelName}
              onChange={(e) => setNewChannelName(e.target.value)}
              placeholder="Nama saluran"
              className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
            />
            <textarea
              rows={2}
              value={newChannelDesc}
              onChange={(e) => setNewChannelDesc(e.target.value)}
              placeholder="Deskripsi singkat saluran..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none resize-none"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setNewChannelOpen(false)} className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                Batal
              </button>
              <button type="submit" className="h-9 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer">
                Buat
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
