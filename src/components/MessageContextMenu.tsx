import { useEffect, useState } from 'react';
import {
  CheckSquare,
  Copy,
  Forward,
  Info,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Reply,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatMessage } from '../utils/chatLogic';
import {
  EXTRA_REACTION_EMOJIS,
  QUICK_REACTION_EMOJIS,
  formatMessageTime,
} from '../utils/chatLogic';

interface MessageContextMenuProps {
  message: ChatMessage;
  isMine: boolean;
  canDeleteForEveryone: boolean;
  currentUserId: number;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onForward: () => void;
  onTogglePin: () => void;
  onToggleStar: () => void;
  onInfo: () => void;
  onSelectMultiple: () => void;
  onDeleteForMe: () => void;
  onDeleteForEveryone: () => void;
}

export function MessageContextMenu({
  message,
  isMine,
  canDeleteForEveryone,
  currentUserId,
  onClose,
  onReact,
  onReply,
  onCopy,
  onEdit,
  onForward,
  onTogglePin,
  onToggleStar,
  onInfo,
  onSelectMultiple,
  onDeleteForMe,
  onDeleteForEveryone,
}: MessageContextMenuProps) {
  const [showMoreEmojis, setShowMoreEmojis] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const myEmojis = new Set(
    (message.reactions ?? [])
      .filter((r) => r.userIds.includes(currentUserId))
      .map((r) => r.emoji),
  );

  const canEdit =
    isMine &&
    !message.poll &&
    !message.event &&
    !message.isViewOnce;

  const canCopy = Boolean(message.body || message.attachment) && !message.isViewOnce;

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Menu tindakan pesan"
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col justify-end sm:justify-center items-center bg-black/40 dark:bg-black/65 backdrop-blur-xl p-3 sm:p-6 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[340px] flex flex-col gap-2.5 animate-ios-context-pop ${
          isMine ? 'sm:items-end' : 'sm:items-start'
        } items-stretch`}
      >
        {/* Floating iOS Reaction Pill */}
        <div className="w-full rounded-[28px] bg-white/95 dark:bg-[#2C2C2E]/95 backdrop-blur-xl px-2.5 py-2 shadow-[0_12px_36px_rgba(0,0,0,0.22)] border border-black/[0.06] dark:border-white/[0.1]">
          <div className="flex items-center justify-between gap-0.5">
            {QUICK_REACTION_EMOJIS.map((emoji) => {
              const active = myEmojis.has(emoji);
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => run(() => onReact(emoji))}
                  aria-label={`Reaksi ${emoji}`}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-[22px] transition-transform duration-150 hover:scale-125 active:scale-95 cursor-pointer ${
                    active ? 'ios-accent-soft ring-1 ring-black/10 dark:ring-white/20' : ''
                  }`}
                >
                  {emoji}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowMoreEmojis((v) => !v)}
              aria-label="Emoji lainnya"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-[#3C3C43] dark:text-[#EBEBF5] hover:bg-black/[0.1] dark:hover:bg-white/[0.16] cursor-pointer shrink-0"
            >
              {showMoreEmojis ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            </button>
          </div>

          {showMoreEmojis && (
            <div className="mt-2 pt-2 border-t border-black/[0.08] dark:border-white/[0.1] grid grid-cols-8 gap-0.5">
              {EXTRA_REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => run(() => onReact(emoji))}
                  aria-label={`Reaksi ${emoji}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.1] active:scale-90 transition-transform cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Highlighted Message Bubble Preview */}
        <div
          className={`w-full max-h-[120px] overflow-hidden rounded-[20px] px-4 py-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.22)] ${
            isMine
              ? 'ios-accent-bg text-white'
              : 'bg-[#E9E9EB] dark:bg-[#262629] text-black dark:text-white'
          }`}
        >
          <div className={`flex items-center justify-between gap-2 text-[11px] mb-0.5 ${isMine ? 'text-white/80' : 'text-[#8E8E93]'}`}>
            <span className="font-semibold truncate">{isMine ? 'Anda' : message.sender.displayName}</span>
            <span className="font-mono tabular-nums shrink-0">{formatMessageTime(message.createdAt)}</span>
          </div>
          <p className="text-[14px] leading-snug line-clamp-3 break-words">
            {message.body || (message.attachment ? `Lampiran: ${message.attachment.name}` : message.poll ? `Polling: ${message.poll.question}` : message.event ? `Acara: ${message.event.title}` : 'Pesan')}
          </p>
        </div>

        {/* Authentic iOS Grouped Context Menu */}
        <div className="w-full rounded-[16px] bg-white/95 dark:bg-[#2C2C2E]/95 backdrop-blur-2xl overflow-hidden shadow-[0_18px_50px_rgba(0,0,0,0.28)] border border-black/[0.06] dark:border-white/[0.1] divide-y divide-black/[0.08] dark:divide-white/[0.1]">
          <MenuItem icon={<Reply className="h-[18px] w-[18px]" />} label="Balas" onClick={() => run(onReply)} />
          {canCopy && (
            <MenuItem icon={<Copy className="h-[18px] w-[18px]" />} label="Salin" onClick={() => run(onCopy)} />
          )}
          {canEdit && (
            <MenuItem
              icon={<Pencil className="h-[18px] w-[18px]" />}
              label={message.body ? 'Edit Pesan' : 'Tambah Keterangan'}
              onClick={() => run(onEdit)}
            />
          )}
          {!message.isViewOnce && (
            <MenuItem icon={<Forward className="h-[18px] w-[18px]" />} label="Teruskan" onClick={() => run(onForward)} />
          )}
          <MenuItem
            icon={message.isPinned ? <PinOff className="h-[18px] w-[18px]" /> : <Pin className="h-[18px] w-[18px]" />}
            label={message.isPinned ? 'Lepas Sematan' : 'Sematkan'}
            onClick={() => run(onTogglePin)}
          />
          <MenuItem
            icon={<Star className={`h-[18px] w-[18px] ${message.isStarred ? 'fill-[#FF9500] text-[#FF9500]' : ''}`} />}
            label={message.isStarred ? 'Hapus Bintang' : 'Bintangi'}
            onClick={() => run(onToggleStar)}
          />
          <MenuItem
            icon={<Info className="h-[18px] w-[18px]" />}
            label="Info Pesan"
            onClick={() => run(onInfo)}
          />
          <MenuItem
            icon={<CheckSquare className="h-[18px] w-[18px]" />}
            label="Pilih Pesan"
            onClick={() => run(onSelectMultiple)}
          />
          <MenuItem
            icon={<Trash2 className="h-[18px] w-[18px]" />}
            label="Hapus untuk Saya"
            danger
            onClick={() => run(onDeleteForMe)}
          />
          {canDeleteForEveryone && (
            <MenuItem
              icon={<Trash2 className="h-[18px] w-[18px]" />}
              label="Hapus untuk Semua Orang"
              danger
              onClick={() => run(onDeleteForEveryone)}
            />
          )}
        </div>

        {/* Mobile cancel bar (authentic iOS Action Sheet feel) */}
        <button
          type="button"
          onClick={onClose}
          className="sm:hidden w-full h-12 rounded-[16px] bg-white/95 dark:bg-[#2C2C2E]/95 text-[16px] font-semibold ios-accent-text shadow-lg cursor-pointer active:scale-[0.98] transition-transform"
        >
          Batal
        </button>
      </div>
    </div>
  );
}

function MenuItem({
  icon,
  label,
  danger,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-[15px] transition-colors cursor-pointer active:bg-black/[0.08] dark:active:bg-white/[0.12] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] ${
        danger ? 'text-[#FF3B30] dark:text-[#FF453A] font-medium' : 'text-black dark:text-white'
      }`}
    >
      <span>{label}</span>
      <span className={danger ? 'text-[#FF3B30] dark:text-[#FF453A]' : 'text-[#3C3C43]/80 dark:text-[#EBEBF5]/80'}>
        {icon}
      </span>
    </button>
  );
}
