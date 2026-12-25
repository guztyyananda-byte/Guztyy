import { useEffect, useState, type FormEvent } from 'react';
import {
  Forward,
  Hash,
  Loader2,
  Lock,
  Megaphone,
  MessageSquare,
  Search,
  Users,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { GlobalSearchResultsDTO, NavTab, RoomSummary } from '../types/chat';
import { formatMessageTime } from '../utils/chatLogic';

export function ForwardModal({
  rooms,
  currentRoomId,
  onClose,
  onForward,
}: {
  rooms: RoomSummary[];
  currentRoomId: number;
  onClose: () => void;
  onForward: (targetRoomId: number) => void;
}) {
  const candidates = rooms.filter((r) => r.id !== currentRoomId && !r.isArchived);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4 animate-fade-in">
      <div className="w-full max-w-sm rounded-[20px] border border-black/8 dark:border-white/10 bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-xl p-4 shadow-2xl animate-ios-context-pop">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-[15px] font-semibold text-[#000000] dark:text-white">
            <Forward className="h-4 w-4 ios-accent-text" />
            Teruskan Pesan ke...
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-[#8E8E93] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-72 overflow-y-auto chat-scrollbar space-y-1">
          {candidates.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">Tidak ada obrolan tujuan lain.</p>
          ) : (
            candidates.map((room) => (
              <button
                key={room.id}
                type="button"
                onClick={() => {
                  onForward(room.id);
                  onClose();
                }}
                className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Hash className="h-4 w-4 text-slate-400 shrink-0" />
                <span className="truncate font-medium">{room.name}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function ChatLockPinModal({
  title,
  onClose,
  onUnlocked,
}: {
  title: string;
  onClose: () => void;
  onUnlocked: () => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setError(null);
    try {
      const res = await authFetch('/api/security/verify-pin', {
        method: 'POST',
        body: JSON.stringify({ kind: 'chatLock', pin }),
      });
      const data = (await res.json()) as { ok?: boolean };
      if (!data.ok) {
        setError('PIN salah. Silakan coba lagi.');
        return;
      }
      onUnlocked();
    } catch {
      setError('Gagal memverifikasi PIN.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-md p-4 animate-fade-in">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-xs rounded-[22px] border border-black/8 dark:border-white/10 bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-xl p-5 shadow-2xl space-y-4 animate-ios-context-pop text-center"
      >
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl ios-accent-soft ios-accent-text">
          <Lock className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-[16px] font-semibold text-[#000000] dark:text-white">{title}</h2>
          <p className="mt-1 text-[12px] text-[#8E8E93]">
            Masukkan 6 digit PIN Kunci Chat untuk membuka.
          </p>
        </div>
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          placeholder="••••••"
          className="w-full h-11 rounded-[12px] border border-black/10 dark:border-white/10 bg-[#F2F2F7] dark:bg-[#2C2C2E] text-center text-lg font-mono tracking-[0.4em] text-[#000000] dark:text-white focus:outline-none focus:ring-2 ios-accent-ring"
        />
        {error && <p className="text-[12px] text-[#FF3B30]">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 h-10 rounded-full bg-[#767680]/12 dark:bg-[#2C2C2E] text-[13px] font-medium text-[#000000] dark:text-white cursor-pointer">
            Batal
          </button>
          <button type="submit" disabled={checking || pin.length !== 6} className="flex-1 h-10 rounded-full ios-accent-bg text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-45 cursor-pointer">
            {checking ? 'Cek...' : 'Buka'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function GlobalSearchModal({
  onClose,
  onSelectRoom,
  onNavigateTab,
}: {
  onClose: () => void;
  onSelectRoom: (roomId: number) => void;
  onNavigateTab: (tab: NavTab) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResultsDTO | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const clean = query.trim();
    if (!clean) {
      setResults(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await authFetch(`/api/search?q=${encodeURIComponent(clean)}`);
        if (res.ok) setResults((await res.json()) as GlobalSearchResultsDTO);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 backdrop-blur-xs p-4 pt-16 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-[20px] border border-black/8 dark:border-white/10 bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-xl shadow-2xl overflow-hidden animate-ios-context-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[#C6C6C8]/50 dark:border-[#38383A] px-4 py-3">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari obrolan, isi pesan, saluran, atau komunitas..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto chat-scrollbar p-3 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-8 gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Mencari di semua percakapan...
            </div>
          ) : !results ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Ketik kata kunci untuk mencari ruang, pesan, saluran, atau komunitas.
            </p>
          ) : results.rooms.length === 0 &&
            results.messages.length === 0 &&
            results.channels.length === 0 &&
            results.communities.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Tidak ditemukan hasil untuk "{query}".
            </p>
          ) : (
            <>
              {results.rooms.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[11px] font-semibold text-slate-400 uppercase">Obrolan</div>
                  {results.rooms.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        onSelectRoom(r.id);
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <MessageSquare className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{r.name}</div>
                        <div className="text-xs text-slate-500 truncate">{r.description}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.messages.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[11px] font-semibold text-slate-400 uppercase">Pesan</div>
                  {results.messages.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onSelectRoom(m.roomId);
                        onClose();
                      }}
                      className="w-full rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{m.senderName} · {m.roomName}</span>
                        <span className="font-mono text-[10px] text-slate-400">{formatMessageTime(m.createdAt)}</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">{m.body}</p>
                    </button>
                  ))}
                </div>
              )}

              {results.channels.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[11px] font-semibold text-slate-400 uppercase">Saluran</div>
                  {results.channels.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onNavigateTab('updates');
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Megaphone className="h-4 w-4 text-sky-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{c.name}</div>
                        <div className="text-xs text-slate-500 truncate">{c.description}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.communities.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[11px] font-semibold text-slate-400 uppercase">Komunitas</div>
                  {results.communities.map((cm) => (
                    <button
                      key={cm.id}
                      type="button"
                      onClick={() => {
                        onNavigateTab('communities');
                        onClose();
                      }}
                      className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Users className="h-4 w-4 text-indigo-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{cm.name}</div>
                        <div className="text-xs text-slate-500 truncate">{cm.description}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function ViewOnceModal({
  payload,
  onClose,
}: {
  payload: {
    body?: string;
    attachmentName?: string | null;
    attachmentMime?: string | null;
    attachmentData?: string | null;
  };
  onClose: () => void;
}) {
  const isImg = payload.attachmentMime?.startsWith('image/');
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 text-white shadow-2xl space-y-4 animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-teal-300">Pesan Sekali Lihat</span>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
        {isImg && payload.attachmentData && payload.attachmentMime && (
          <img
            src={`data:${payload.attachmentMime};base64,${payload.attachmentData}`}
            alt={payload.attachmentName || 'Media sekali lihat'}
            className="max-h-[60vh] w-full rounded-xl object-contain bg-black"
          />
        )}
        {payload.body && <p className="text-sm leading-relaxed whitespace-pre-wrap">{payload.body}</p>}
        <p className="text-[11px] text-slate-400 text-center">
          Pesan ini telah ditandai sudah dibuka dan tidak dapat dilihat kembali setelah jendela ini ditutup.
        </p>
      </div>
    </div>
  );
}
