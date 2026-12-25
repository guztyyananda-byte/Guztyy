import { useEffect, useState } from 'react';
import { CheckCheck, Clock, Loader2, Lock, Star, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { RoomMember } from '../types/chat';
import { formatMessageTime, getReadReceiptInfo, type ChatMessage } from '../utils/chatLogic';
import { countMessageStats, formatLocalDateTimeFull } from '../utils/iosPreferences';

export function MessageInfoModal({
  message,
  currentUserId,
  members,
  onClose,
}: {
  message: ChatMessage;
  currentUserId: number;
  members: RoomMember[];
  onClose: () => void;
}) {
  const isMine = message.sender.id === currentUserId;
  const receipt = isMine ? getReadReceiptInfo(message, currentUserId, members) : null;
  const stats = countMessageStats(message.body || '');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Info pesan"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 dark:bg-black/65 backdrop-blur-sm p-0 sm:p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-t-[24px] sm:rounded-[20px] bg-[#F2F2F7] dark:bg-[#1C1C1E] overflow-hidden shadow-2xl animate-ios-sheet-up sm:animate-modal-in border border-black/[0.06] dark:border-white/[0.1]"
      >
        <div className="flex items-center justify-between px-4 py-3.5 bg-white dark:bg-[#2C2C2E] border-b border-black/[0.08] dark:border-white/[0.1]">
          <h2 className="text-[16px] font-semibold text-black dark:text-white">Info Pesan</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup info pesan"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-[#3C3C43] dark:text-[#EBEBF5] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto chat-scrollbar">
          {/* Preview */}
          <div className={`rounded-[18px] px-4 py-3 ${isMine ? 'ios-accent-bg text-white' : 'bg-[#E9E9EB] dark:bg-[#2C2C2E] text-black dark:text-white'}`}>
            <p className="text-[14px] leading-relaxed break-words">
              {message.body || (message.attachment ? `Lampiran: ${message.attachment.name}` : 'Pesan khusus')}
            </p>
            <div className={`mt-1 text-[11px] flex items-center justify-end gap-1 ${isMine ? 'text-white/80' : 'text-[#8E8E93]'}`}>
              <span className="font-mono tabular-nums">{formatMessageTime(message.createdAt)}</span>
              {message.editedAt && <span>· diedit</span>}
            </div>
          </div>

          {/* Details grouped card */}
          <div className="ios-grouped-card divide-y divide-black/[0.08] dark:divide-white/[0.08] overflow-hidden text-[14px]">
            <div className="flex items-center justify-between px-4 py-2.5">
              <span className="text-[#8E8E93]">Pengirim</span>
              <span className="font-medium text-black dark:text-white">{isMine ? 'Anda' : message.sender.displayName}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <span className="text-[#8E8E93]">Dikirim</span>
              <span className="font-mono text-[12px] tabular-nums text-black dark:text-white">{formatLocalDateTimeFull(message.createdAt)}</span>
            </div>
            {message.editedAt && (
              <div className="flex items-center justify-between px-4 py-2.5">
                <span className="text-[#8E8E93]">Terakhir Diedit</span>
                <span className="font-mono text-[12px] tabular-nums text-black dark:text-white">{formatLocalDateTimeFull(message.editedAt)}</span>
              </div>
            )}
            <div className="flex items-center justify-between px-4 py-2.5">
              <span className="text-[#8E8E93]">Panjang Teks</span>
              <span className="font-mono text-[12px] tabular-nums text-black dark:text-white">
                {stats.words} kata · {stats.chars} karakter
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <span className="text-[#8E8E93]">Status</span>
              <span className="inline-flex items-center gap-1 text-[13px] font-medium text-black dark:text-white">
                {receipt ? receipt.shortLabel : 'Diterima'}
                {message.isStarred && <Star className="h-3.5 w-3.5 fill-[#FF9500] text-[#FF9500]" />}
              </span>
            </div>
          </div>

          {/* Read receipts breakdown */}
          {isMine && receipt && (
            <div className="ios-grouped-card overflow-hidden">
              <div className="flex items-center gap-2 px-4 py-2.5 border-b border-black/[0.08] dark:border-white/[0.08] text-[13px] font-semibold ios-accent-text">
                <CheckCheck className="h-4 w-4" />
                <span>Dibaca Oleh ({receipt.readers.length})</span>
              </div>
              {receipt.readers.length === 0 ? (
                <div className="px-4 py-4 flex items-center gap-2 text-[13px] text-[#8E8E93]">
                  <Clock className="h-4 w-4" /> Belum ada yang membaca pesan ini.
                </div>
              ) : (
                <div className="divide-y divide-black/[0.08] dark:divide-white/[0.08]">
                  {receipt.readers.map((r) => (
                    <div key={r.id} className="flex items-center justify-between px-4 py-2.5 text-[14px]">
                      <span className="font-medium text-black dark:text-white">{r.displayName}</span>
                      <span className="font-mono text-[12px] tabular-nums text-[#8E8E93]">{formatMessageTime(r.lastReadAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface StarredItem {
  id: number;
  roomId: number;
  roomName: string;
  senderName: string;
  body: string;
  createdAt: string;
}

export function StarredMessagesModal({
  onClose,
  onSelectRoom,
}: {
  onClose: () => void;
  onSelectRoom: (roomId: number) => void;
}) {
  const [items, setItems] = useState<StarredItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const res = await authFetch('/api/starred');
        if (res.ok) {
          const data = (await res.json()) as { items?: StarredItem[] };
          setItems(data.items ?? []);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pesan berbintang"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 dark:bg-black/65 backdrop-blur-sm p-0 sm:p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-[24px] sm:rounded-[20px] bg-[#F2F2F7] dark:bg-[#1C1C1E] overflow-hidden shadow-2xl animate-ios-sheet-up sm:animate-modal-in border border-black/[0.06] dark:border-white/[0.1]"
      >
        <div className="flex items-center justify-between px-4 py-3.5 bg-white dark:bg-[#2C2C2E] border-b border-black/[0.08] dark:border-white/[0.1]">
          <div className="flex items-center gap-2 text-[16px] font-semibold text-black dark:text-white">
            <Star className="h-4.5 w-4.5 fill-[#FF9500] text-[#FF9500]" />
            <span>Pesan Berbintang</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pesan berbintang"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-[#3C3C43] dark:text-[#EBEBF5] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 max-h-[65vh] overflow-y-auto chat-scrollbar">
          {loading ? (
            <div className="flex items-center justify-center py-10 gap-2 text-[13px] text-[#8E8E93]">
              <Loader2 className="h-4 w-4 animate-spin" /> Memuat pesan berbintang...
            </div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <Star className="h-8 w-8 mx-auto text-[#C7C7CC] dark:text-[#48484A] mb-2" />
              <p className="text-[15px] font-medium text-black dark:text-white">Belum ada pesan berbintang</p>
              <p className="text-[13px] text-[#8E8E93]">Tekan lama pesan mana saja lalu pilih Bintangi.</p>
            </div>
          ) : (
            <div className="ios-grouped-card divide-y divide-black/[0.08] dark:divide-white/[0.08] overflow-hidden">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectRoom(item.roomId);
                    onClose();
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.05] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-semibold ios-accent-text truncate">{item.senderName} · {item.roomName}</span>
                    <span className="font-mono tabular-nums text-[#8E8E93] shrink-0">{formatMessageTime(item.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-[14px] text-black dark:text-white line-clamp-2">{item.body || 'Lampiran'}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AppLockOverlay({
  onUnlocked,
}: {
  onUnlocked: () => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const tryVerify = async (digits: string) => {
    setChecking(true);
    setError(null);
    try {
      const res = await authFetch('/api/security/verify-pin', {
        method: 'POST',
        body: JSON.stringify({ kind: 'chatLock', pin: digits }),
      });
      const data = (await res.json()) as { ok?: boolean };
      if (!data.ok) {
        setError('PIN salah. Silakan coba lagi.');
        setPin('');
        return;
      }
      onUnlocked();
    } catch {
      setError('Gagal memverifikasi PIN.');
      setPin('');
    } finally {
      setChecking(false);
    }
  };

  const pushDigit = (d: string) => {
    if (checking || pin.length >= 6) return;
    const next = `${pin}${d}`;
    setPin(next);
    setError(null);
    if (next.length === 6) {
      void tryVerify(next);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kunci aplikasi Obrol"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#F2F2F7]/95 dark:bg-black/95 backdrop-blur-2xl p-6 animate-fade-in"
    >
      <div className="w-full max-w-[280px] text-center space-y-6">
        <div className="space-y-2">
          <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl ios-accent-bg text-white shadow-lg">
            <Lock className="h-7 w-7" />
          </div>
          <h1 className="text-[20px] font-semibold text-black dark:text-white">Obrol Terkunci</h1>
          <p className="text-[13px] text-[#8E8E93]">Masukkan 6 digit kode sandi Anda</p>
        </div>

        {/* Authentic iPhone PIN dots */}
        <div className="flex items-center justify-center gap-3.5 py-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span
              key={i}
              className={`h-3.5 w-3.5 rounded-full transition-all duration-150 ${
                i < pin.length
                  ? 'ios-accent-bg scale-110'
                  : 'border-[1.5px] border-[#8E8E93]'
              }`}
            />
          ))}
        </div>

        {error && <p className="text-[13px] text-[#FF3B30] font-medium">{error}</p>}

        {/* Authentic iPhone numeric keypad */}
        <div className="grid grid-cols-3 gap-4 pt-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => pushDigit(n)}
              className="mx-auto h-[68px] w-[68px] rounded-full bg-white/90 dark:bg-[#2C2C2E] text-[26px] font-normal text-black dark:text-white shadow-xs active:scale-95 active:bg-black/10 dark:active:bg-white/20 transition-all cursor-pointer"
            >
              {n}
            </button>
          ))}
          <div />
          <button
            type="button"
            onClick={() => pushDigit('0')}
            className="mx-auto h-[68px] w-[68px] rounded-full bg-white/90 dark:bg-[#2C2C2E] text-[26px] font-normal text-black dark:text-white shadow-xs active:scale-95 active:bg-black/10 dark:active:bg-white/20 transition-all cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setPin((p) => p.slice(0, -1))}
            className="mx-auto h-[68px] w-[68px] rounded-full text-[15px] font-medium ios-accent-text active:opacity-60 cursor-pointer"
          >
            Hapus
          </button>
        </div>
      </div>
    </div>
  );
}
