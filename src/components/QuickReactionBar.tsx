import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  EXTRA_REACTION_EMOJIS,
  QUICK_REACTION_EMOJIS,
  type ReactionSummary,
} from '../utils/chatLogic';

interface QuickReactionBarProps {
  reactions: ReactionSummary[];
  currentUserId: number;
  align: 'left' | 'right';
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

export function QuickReactionBar({
  reactions,
  currentUserId,
  align,
  onSelect,
  onClose,
}: QuickReactionBarProps) {
  const [expanded, setExpanded] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose]);

  const myEmojis = new Set(
    reactions
      .filter((r) => r.userIds.includes(currentUserId))
      .map((r) => r.emoji),
  );

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label="Reaksi emoji kilat"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className={`absolute bottom-full mb-2 z-40 w-max max-w-[min(328px,calc(100vw-32px))] rounded-[26px] bg-white/95 dark:bg-[#2C2C2E]/95 backdrop-blur-2xl p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.22)] border border-black/[0.08] dark:border-white/[0.12] animate-ios-react-bar ${
        align === 'right' ? 'right-0 origin-bottom-right' : 'left-0 origin-bottom-left'
      }`}
    >
      <div className="flex items-center gap-0.5">
        {QUICK_REACTION_EMOJIS.map((emoji, idx) => {
          const active = myEmojis.has(emoji);
          return (
            <button
              key={emoji}
              type="button"
              onClick={() => onSelect(emoji)}
              aria-label={`Reaksi ${emoji}`}
              aria-pressed={active}
              style={{ animationDelay: `${idx * 28}ms` }}
              className={`animate-ios-react-item inline-flex h-10 w-10 items-center justify-center rounded-full text-[22px] leading-none transition-transform duration-150 ease-out hover:scale-125 hover:-translate-y-1 active:scale-90 cursor-pointer ${
                active
                  ? 'ios-accent-soft ring-1 ring-[var(--ios-accent)]/40'
                  : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.1]'
              }`}
            >
              {emoji}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-label={expanded ? 'Tutup emoji lainnya' : 'Emoji lainnya'}
          aria-expanded={expanded}
          style={{ animationDelay: `${QUICK_REACTION_EMOJIS.length * 28}ms` }}
          className="animate-ios-react-item inline-flex h-9 w-9 ml-0.5 items-center justify-center rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-[#3C3C43] dark:text-[#EBEBF5] hover:bg-black/[0.12] dark:hover:bg-white/[0.18] active:scale-90 transition-all cursor-pointer shrink-0"
        >
          {expanded ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-1.5 pt-1.5 border-t border-black/[0.07] dark:border-white/[0.1] grid grid-cols-8 gap-0.5 animate-ios-react-grid">
          {EXTRA_REACTION_EMOJIS.map((emoji, idx) => {
            const active = myEmojis.has(emoji);
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => onSelect(emoji)}
                aria-label={`Reaksi ${emoji}`}
                aria-pressed={active}
                style={{ animationDelay: `${idx * 14}ms` }}
                className={`animate-ios-react-item inline-flex h-9 w-9 items-center justify-center rounded-full text-[18px] leading-none transition-transform duration-150 hover:scale-120 active:scale-90 cursor-pointer ${
                  active
                    ? 'ios-accent-soft ring-1 ring-[var(--ios-accent)]/40'
                    : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.1]'
                }`}
              >
                {emoji}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
