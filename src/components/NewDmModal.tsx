import { useEffect, useState } from 'react';
import { Loader2, MessageCircle, Search, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { DirectoryUser, RoomSummary } from '../types/chat';
import { Avatar } from './Avatar';

interface NewDmModalProps {
  onlineUserIds: number[];
  onClose: () => void;
  onOpened: (room: RoomSummary) => void;
}

export function NewDmModal({ onlineUserIds, onClose, onOpened }: NewDmModalProps) {
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [startingId, setStartingId] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await authFetch('/api/users');
        const data = (await res.json()) as { users?: DirectoryUser[]; error?: string };
        if (!res.ok || !data.users) {
          if (active) setError(data.error || 'Gagal memuat daftar pengguna.');
          return;
        }
        if (active) setUsers(data.users);
      } catch {
        if (active) setError('Tidak dapat terhubung ke server.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const onlineSet = new Set(onlineUserIds);
  const filtered = users
    .filter((u) => u.displayName.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => {
      const ao = onlineSet.has(a.id) ? 1 : 0;
      const bo = onlineSet.has(b.id) ? 1 : 0;
      if (ao !== bo) return bo - ao;
      return a.displayName.localeCompare(b.displayName);
    });

  const handleStartDm = async (targetUserId: number) => {
    setError(null);
    setStartingId(targetUserId);
    try {
      const res = await authFetch('/api/rooms/dm', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      const data = (await res.json()) as { room?: RoomSummary; error?: string };
      if (!res.ok || !data.room) {
        setError(data.error || 'Gagal membuka obrolan pribadi.');
        return;
      }
      onOpened(data.room);
      onClose();
    } catch {
      setError('Gagal membuka obrolan pribadi.');
    } finally {
      setStartingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-dm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-2xl flex flex-col max-h-[80vh] animate-modal-in overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 px-5 py-4 shrink-0">
          <h2 id="new-dm-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Mulai Obrolan Pribadi
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog obrolan pribadi"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="relative">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              autoFocus
              aria-label="Cari pengguna"
              placeholder="Cari nama pengguna..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>
          {error && (
            <div role="alert" className="mt-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-red-300">
              {error}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto chat-scrollbar p-2">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-slate-500 dark:text-slate-400 gap-2 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Memuat pengguna...
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Belum ada pengguna lain ditemukan
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Ajak teman masuk ke Obrol agar dapat memulai pesan langsung.
              </p>
            </div>
          ) : (
            <ul className="space-y-1">
              {filtered.map((u) => {
                const isOnline = onlineSet.has(u.id);
                const busy = startingId === u.id;
                return (
                  <li key={u.id}>
                    <button
                      type="button"
                      disabled={startingId !== null}
                      onClick={() => void handleStartDm(u.id)}
                      className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <Avatar
                        name={u.displayName}
                        avatarUrl={u.avatarUrl}
                        seed={u.uid}
                        size="md"
                        online={isOnline}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {u.displayName}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className={isOnline ? 'text-emerald-700 dark:text-emerald-400 font-medium' : ''}>
                            {isOnline ? 'Online' : 'Offline'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{u.authProvider === 'phone' ? 'Telepon' : 'Google'}</span>
                        </div>
                      </div>
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin text-teal-700 shrink-0" aria-hidden="true" />
                      ) : (
                        <MessageCircle className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
