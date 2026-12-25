import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, CheckCheck, Clock } from 'lucide-react';
import {
  formatMessageTime,
  getInitials,
  type ReadReceiptInfo,
} from '../utils/chatLogic';

interface ReadReceiptProps {
  info: ReadReceiptInfo;
  createdAt: string;
  showLabel?: boolean;
}

export function ReadReceipt({ info, createdAt, showLabel = false }: ReadReceiptProps) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const isRead = info.status === 'read';
  const isFailed = info.status === 'failed';
  const canInspect = info.readers.length > 0;
  const open = canInspect && (hovered || pinned);

  useEffect(() => {
    if (!pinned) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setPinned(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinned(false);
        setHovered(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [pinned]);

  const icon = (() => {
    if (info.status === 'failed') {
      return <AlertCircle className="h-3.5 w-3.5 text-[#FF3B30] shrink-0" aria-hidden="true" />;
    }
    if (info.status === 'sending') {
      return <Clock className="h-3 w-3 text-white/70 animate-pulse shrink-0" aria-hidden="true" />;
    }
    if (isRead) {
      return (
        <CheckCheck
          key="read"
          className="h-3.5 w-3.5 text-white drop-shadow-[0_0_4px_rgba(255,255,255,0.45)] animate-receipt-pop shrink-0"
          aria-hidden="true"
        />
      );
    }
    return <Check key="sent" className="h-3.5 w-3.5 text-white/70 shrink-0" aria-hidden="true" />;
  })();

  const timeText = formatMessageTime(createdAt);

  return (
    <span
      ref={wrapRef}
      className="relative inline-flex items-center gap-1 select-none"
      onMouseEnter={() => {
        if (canInspect) setHovered(true);
      }}
      onMouseLeave={() => setHovered(false)}
    >
      {timeText && (
        <span
          className={`font-mono tabular-nums text-[10px] leading-none ${
            isFailed ? 'text-[#FF3B30]' : 'text-white/75'
          }`}
        >
          {timeText}
        </span>
      )}

      {canInspect ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setPinned((v) => !v);
          }}
          title={info.summary}
          aria-label={isRead ? 'Dibaca' : info.shortLabel}
          aria-expanded={open}
          className="inline-flex items-center gap-0.5 rounded px-0.5 py-0.5 transition-opacity hover:opacity-100 cursor-pointer"
        >
          {icon}
          {showLabel && (
            <span className="text-[10px] font-medium leading-none tracking-tight text-white/95">
              {info.shortLabel}
            </span>
          )}
        </button>
      ) : (
        <span
          title={info.summary}
          aria-label={info.shortLabel}
          className="inline-flex items-center gap-0.5"
        >
          {icon}
          {showLabel && (
            <span
              className={`text-[10px] font-medium leading-none tracking-tight ${
                isFailed ? 'text-[#FF3B30]' : 'text-white/80'
              }`}
            >
              {info.shortLabel}
            </span>
          )}
        </span>
      )}

      {open && (
        <div
          role="tooltip"
          className="absolute bottom-full right-0 mb-2 z-30 w-52 rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[#2C2C2E]/95 backdrop-blur-2xl p-2.5 shadow-xl text-left text-black dark:text-white animate-popover-up"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold ios-accent-text pb-1.5 mb-1.5 border-b border-black/[0.08] dark:border-white/[0.1]">
            <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Dibaca oleh ({info.readers.length})</span>
          </div>
          <ul className="space-y-1.5 max-h-36 overflow-y-auto chat-scrollbar">
            {info.readers.slice(0, 8).map((reader) => (
              <li key={reader.id} className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ios-accent-soft text-[9px] font-bold ios-accent-text"
                  >
                    {getInitials(reader.displayName)}
                  </span>
                  <span className="truncate font-medium text-black dark:text-white">
                    {reader.displayName}
                  </span>
                </span>
                <span className="font-mono tabular-nums text-[10px] text-[#8E8E93] shrink-0">
                  {formatMessageTime(reader.lastReadAt)}
                </span>
              </li>
            ))}
            {info.readers.length > 8 && (
              <li className="text-[10px] text-[#8E8E93] pt-0.5">
                +{info.readers.length - 8} pembaca lainnya
              </li>
            )}
          </ul>
        </div>
      )}
    </span>
  );
}
