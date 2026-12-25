import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  ArrowUp,
  BarChart3,
  CalendarDays,
  FileText,
  Loader2,
  Mic,
  Paperclip,
  Plus,
  Smile,
  Square,
  X,
} from 'lucide-react';
import {
  MAX_ATTACHMENT_BYTES,
  formatCallDuration,
  formatFileSize,
  isAllowedAttachmentMime,
  isImageMime,
  type ChatMessage,
} from '../utils/chatLogic';
import { unlockAudio } from '../utils/sound';

const QUICK_EMOJIS = [
  '👍', '😄', '🙏', '🔥', '🎉', '✅',
  '❤️', '😊', '😂', '👏', '💡', '🚀',
  '☕', '👌', '🤝', '📌', '⚡', '✨',
];

interface SelectedAttachment {
  file: File;
  previewUrl: string | null;
}

interface MessageComposerProps {
  roomId: number;
  roomName: string;
  replyTo: ChatMessage | null;
  disabled?: boolean;
  uploading?: boolean;
  isGroupRoom?: boolean;
  enterToSend?: boolean;
  onCancelReply: () => void;
  onSend: (text: string, attachment?: File | null, opts?: { isViewOnce?: boolean; messageType?: string }) => void;
  onTypingChange: (isTyping: boolean) => void;
  onFileError: (message: string) => void;
  onOpenPoll?: () => void;
  onOpenEvent?: () => void;
}

export function MessageComposer({
  roomId,
  roomName,
  replyTo,
  disabled,
  uploading,
  isGroupRoom,
  enterToSend = true,
  onCancelReply,
  onSend,
  onTypingChange,
  onFileError,
  onOpenPoll,
  onOpenEvent,
}: MessageComposerProps) {
  const draftKey = `obrol_draft_${roomId}`;
  const [text, setText] = useState(() => {
    try {
      return localStorage.getItem(draftKey) || '';
    } catch {
      return '';
    }
  });
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [isViewOnce, setIsViewOnce] = useState(false);
  const [attachment, setAttachment] = useState<SelectedAttachment | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const emojiContainerRef = useRef<HTMLDivElement>(null);
  const toolsContainerRef = useRef<HTMLDivElement>(null);
  const typingStopTimerRef = useRef<number | null>(null);
  const lastTypingEmitRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      setText(localStorage.getItem(`obrol_draft_${roomId}`) || '');
    } catch {
      setText('');
    }
    setIsViewOnce(false);
  }, [roomId]);

  useEffect(() => {
    try {
      if (text) localStorage.setItem(draftKey, text);
      else localStorage.removeItem(draftKey);
    } catch {
      // ignore storage errors
    }
  }, [draftKey, text]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [text]);

  useEffect(() => {
    if (replyTo) textareaRef.current?.focus();
  }, [replyTo]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (emojiContainerRef.current && !emojiContainerRef.current.contains(e.target as Node)) {
        setEmojiOpen(false);
      }
      if (toolsContainerRef.current && !toolsContainerRef.current.contains(e.target as Node)) {
        setToolsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    return () => {
      if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (attachment?.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
    };
  }, [attachment?.previewUrl]);

  const clearAttachment = () => {
    if (attachment?.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
    setAttachment(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const stopTyping = () => {
    if (typingStopTimerRef.current) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    lastTypingEmitRef.current = 0;
    onTypingChange(false);
  };

  const handleTextChange = (next: string) => {
    setText(next);
    if (!next.trim()) {
      stopTyping();
      return;
    }
    const now = Date.now();
    if (now - lastTypingEmitRef.current > 1800) {
      lastTypingEmitRef.current = now;
      onTypingChange(true);
    }
    if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = window.setTimeout(stopTyping, 2800);
  };

  const handleFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAllowedAttachmentMime(file.type)) {
      onFileError('Format file tidak didukung. Gunakan gambar, video MP4/WebM, audio, PDF, TXT, DOCX, XLSX, atau ZIP.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      onFileError('Ukuran file maksimal 2,5 MB.');
      e.target.value = '';
      return;
    }
    if (attachment?.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
    setAttachment({
      file,
      previewUrl: isImageMime(file.type) ? URL.createObjectURL(file) : null,
    });
    setToolsOpen(false);
    textareaRef.current?.focus();
  };

  const startVoiceRecord = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onFileError('Perekaman pesan suara tidak didukung di browser ini.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordChunksRef.current, { type: mime.split(';')[0] });
        if (blob.size > 0 && blob.size <= MAX_ATTACHMENT_BYTES) {
          const ext = mime.includes('mp4') ? 'm4a' : 'webm';
          const file = new File([blob], `pesan-suara-${Date.now()}.${ext}`, {
            type: mime.split(';')[0],
          });
          onSend('', file, { messageType: 'voice' });
        } else if (blob.size > MAX_ATTACHMENT_BYTES) {
          onFileError('Rekaman suara melebihi batas 2,5 MB.');
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      onFileError('Izin mikrofon ditolak atau perangkat audio tidak tersedia.');
    }
  };

  const stopVoiceRecord = (cancel = false) => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      if (cancel) {
        rec.onstop = () => {
          rec.stream.getTracks().forEach((t) => t.stop());
        };
      }
      rec.stop();
    }
    recorderRef.current = null;
    setRecording(false);
    setRecordSeconds(0);
  };

  const submitMessage = () => {
    const clean = text.trim();
    if ((!clean && !attachment) || disabled || uploading) return;
    unlockAudio();
    onSend(clean, attachment?.file ?? null, isViewOnce ? { isViewOnce: true } : undefined);
    setText('');
    setIsViewOnce(false);
    clearAttachment();
    setEmojiOpen(false);
    setToolsOpen(false);
    stopTyping();
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (enterToSend && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  const canSend = (Boolean(text.trim()) || Boolean(attachment)) && !disabled && !uploading;

  return (
    <div className="ios-glass border-t border-black/[0.08] dark:border-white/[0.1] px-3 py-2 sm:px-4 shrink-0 space-y-2">
      {replyTo && (
        <div className="flex items-center justify-between gap-2 rounded-[14px] bg-black/[0.05] dark:bg-white/[0.08] px-3.5 py-2 text-[13px] animate-slide-down">
          <div className="min-w-0 flex-1">
            <span className="font-semibold ios-accent-text">
              Membalas {replyTo.sender.displayName}
            </span>
            <p className="truncate text-[#3C3C43]/80 dark:text-[#EBEBF5]/75 mt-0.5 text-[12.5px]">
              {replyTo.body || (replyTo.attachment ? `Lampiran: ${replyTo.attachment.name}` : '')}
            </p>
          </div>
          <button type="button" onClick={onCancelReply} aria-label="Batalkan balasan" className="rounded-full p-1 text-[#8E8E93] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {attachment && (
        <div className="flex items-center justify-between gap-3 rounded-[14px] bg-black/[0.05] dark:bg-white/[0.08] px-3 py-2 text-[13px] animate-slide-down">
          <div className="flex items-center gap-2.5 min-w-0">
            {attachment.previewUrl ? (
              <img src={attachment.previewUrl} alt={attachment.file.name} className="h-10 w-10 rounded-[10px] object-cover shrink-0" />
            ) : (
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-white dark:bg-[#2C2C2E] ios-accent-text">
                <FileText className="h-4.5 w-4.5" />
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate font-medium text-black dark:text-white">{attachment.file.name}</div>
              <div className="text-[11px] font-mono tabular-nums text-[#8E8E93]">{formatFileSize(attachment.file.size)}</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsViewOnce((v) => !v)}
              title="Pesan sekali lihat"
              className={`h-7 px-2.5 rounded-full text-[11.5px] font-semibold border cursor-pointer transition-colors ${
                isViewOnce
                  ? 'border-transparent ios-accent-bg text-white'
                  : 'border-black/15 dark:border-white/20 text-[#3C3C43] dark:text-[#EBEBF5]'
              }`}
            >
              1× Lihat
            </button>
            <button type="button" onClick={clearAttachment} aria-label="Hapus lampiran terpilih" className="rounded-full p-1 text-[#8E8E93] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {recording ? (
        <div className="flex items-center justify-between gap-3 rounded-full bg-[#FF3B30]/10 dark:bg-[#FF453A]/15 border border-[#FF3B30]/30 px-4 h-10 animate-fade-in">
          <div className="flex items-center gap-2 text-[13px] font-medium text-[#FF3B30] dark:text-[#FF453A]">
            <span className="h-2.5 w-2.5 rounded-full bg-[#FF3B30] animate-pulse" />
            <span>Merekam...</span>
            <span className="font-mono tabular-nums">{formatCallDuration(recordSeconds)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stopVoiceRecord(true)}
              className="rounded-full px-3 py-1 text-[13px] text-[#3C3C43] dark:text-[#EBEBF5] hover:bg-black/5 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => stopVoiceRecord(false)}
              className="inline-flex items-center gap-1 rounded-full ios-accent-bg px-3 py-1 text-[12.5px] font-semibold text-white cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" /> Kirim
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,audio/*,.pdf,.txt,.docx,.xlsx,.zip"
            onChange={handleFileSelected}
          />

          {/* iOS circular + attachment button */}
          <div ref={toolsContainerRef} className="relative shrink-0 pb-0.5">
            <button
              type="button"
              disabled={disabled || uploading}
              onClick={() => (isGroupRoom ? setToolsOpen((o) => !o) : fileInputRef.current?.click())}
              aria-label="Lampirkan file atau buat polling"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#767680]/[0.12] dark:bg-[#2C2C2E] text-[#3C3C43] dark:text-[#EBEBF5] hover:bg-[#767680]/[0.2] active:scale-95 transition-all cursor-pointer"
            >
              {isGroupRoom ? <Plus className="h-5 w-5" /> : <Paperclip className="h-4.5 w-4.5" />}
            </button>
            {toolsOpen && (
              <div className="absolute bottom-full left-0 mb-2 w-48 rounded-[16px] border border-black/[0.08] dark:border-white/[0.1] bg-white/95 dark:bg-[#2C2C2E]/95 backdrop-blur-2xl p-1.5 shadow-2xl z-30 animate-popover-up space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setToolsOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-2.5 rounded-[11px] px-3 py-2 text-[13.5px] text-black dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  <Paperclip className="h-4 w-4 ios-accent-text" /> Foto / Video / File
                </button>
                {onOpenPoll && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenPoll();
                    }}
                    className="w-full flex items-center gap-2.5 rounded-[11px] px-3 py-2 text-[13.5px] text-black dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                  >
                    <BarChart3 className="h-4 w-4 text-[#5856D6]" /> Polling Grup
                  </button>
                )}
                {onOpenEvent && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenEvent();
                    }}
                    className="w-full flex items-center gap-2.5 rounded-[11px] px-3 py-2 text-[13.5px] text-black dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                  >
                    <CalendarDays className="h-4 w-4 text-[#FF9500]" /> Acara Grup
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Authentic iMessage pill input wrapper */}
          <div className="flex flex-1 min-w-0 items-end gap-1.5 rounded-[22px] border border-black/[0.14] dark:border-white/[0.18] bg-white/95 dark:bg-[#1C1C1E]/95 pl-3.5 pr-1.5 py-1 transition-all focus-within:border-black/25 dark:focus-within:border-white/30">
            <textarea
              ref={textareaRef}
              rows={1}
              maxLength={2000}
              disabled={disabled}
              value={text}
              onChange={(e) => handleTextChange(e.target.value)}
              onKeyDown={handleKeyDown}
              onBlur={stopTyping}
              aria-label={`Tulis pesan ke ${roomName}`}
              placeholder="iMessage · Tulis pesan..."
              className="flex-1 min-w-0 min-h-[30px] max-h-[128px] resize-none bg-transparent py-1 text-[15px] leading-[22px] text-black dark:text-white placeholder:text-[#8E8E93] focus:outline-none disabled:opacity-50"
            />

            <div ref={emojiContainerRef} className="relative shrink-0">
              <button
                type="button"
                disabled={disabled}
                onClick={() => setEmojiOpen((o) => !o)}
                aria-label="Pilih emoji"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#8E8E93] hover:text-black dark:hover:text-white cursor-pointer"
              >
                <Smile className="h-5 w-5" />
              </button>
              {emojiOpen && (
                <div className="absolute bottom-full right-0 mb-2 grid grid-cols-6 gap-1 rounded-[18px] border border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[#2C2C2E]/95 backdrop-blur-2xl p-2 shadow-2xl z-30 w-[236px] animate-popover-up">
                  {QUICK_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        handleTextChange(`${text}${emoji}`);
                        setEmojiOpen(false);
                        textareaRef.current?.focus();
                      }}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {canSend ? (
              <button
                type="button"
                onClick={submitMessage}
                disabled={uploading}
                aria-label="Kirim pesan"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ios-accent-bg text-white active:scale-90 transition-all cursor-pointer shadow-xs"
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4.5 w-4.5 stroke-[2.5]" />}
              </button>
            ) : (
              <button
                type="button"
                disabled={disabled || uploading}
                onClick={() => void startVoiceRecord()}
                aria-label="Rekam pesan suara"
                title="Rekam pesan suara"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#8E8E93] hover:text-black dark:hover:text-white cursor-pointer"
              >
                <Mic className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
