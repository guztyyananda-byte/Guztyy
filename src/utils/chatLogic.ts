import type { GroupEventDTO, PollDTO } from '../types/chat.ts';

export interface ChatSender {
  id: number;
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  authProvider: string;
}

export interface ReplyPreview {
  id: number;
  body: string;
  senderName: string;
  hasAttachment?: boolean;
}

export interface AttachmentMeta {
  messageId: number;
  name: string;
  mime: string;
  size: number;
  isImage: boolean;
  isAudio?: boolean;
  isVideo?: boolean;
}

export interface ReactionSummary {
  emoji: string;
  count: number;
  userIds: number[];
}

export interface ChatMessage {
  id: number;
  roomId: number;
  body: string;
  messageType?: 'text' | 'voice' | 'poll' | 'event' | 'forwarded' | 'ai' | string;
  forwardedFromName?: string | null;
  clientTempId: string | null;
  createdAt: string;
  editedAt?: string | null;
  expiresAt?: string | null;
  isPinned?: boolean;
  isStarred?: boolean;
  isViewOnce?: boolean;
  viewOnceOpenedAt?: string | null;
  replyTo?: ReplyPreview | null;
  attachment?: AttachmentMeta | null;
  reactions?: ReactionSummary[];
  poll?: PollDTO | null;
  event?: GroupEventDTO | null;
  sender: ChatSender;
  pending?: boolean;
  failed?: boolean;
}

export interface TypingUser {
  id: number;
  displayName: string;
}

export interface MessageGroup {
  dateKey: string;
  dateLabel: string;
  clusters: Array<{
    senderId: number;
    sender: ChatSender;
    messages: ChatMessage[];
  }>;
}

export const MAX_ATTACHMENT_BYTES = 2.5 * 1024 * 1024; // 2.5 MB

export const ALLOWED_ATTACHMENT_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'video/mp4',
  'video/webm',
]);

export const QUICK_REACTION_EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];

export const EXTRA_REACTION_EMOJIS = [
  '🔥', '👏', '🎉', '✅', '💯', '😍', '🤝', '👌',
  '🥺', '😅', '🤔', '😎', '⭐', '🚀', '☕', '💔',
];

export const STATUS_BG_COLORS = [
  '#0f766e', // teal
  '#0369a1', // sky
  '#4338ca', // indigo
  '#334155', // slate
  '#047857', // emerald
  '#b45309', // amber
  '#be123c', // rose
  '#6d28d9', // violet
];

export function isAllowedAttachmentMime(mime: string): boolean {
  const base = mime.trim().toLowerCase().split(';')[0].trim();
  return ALLOWED_ATTACHMENT_MIMES.has(base);
}

export function isImageMime(mime: string): boolean {
  const base = mime.trim().toLowerCase().split(';')[0].trim();
  return (
    base === 'image/png' ||
    base === 'image/jpeg' ||
    base === 'image/webp' ||
    base === 'image/gif'
  );
}

export function isAudioMime(mime: string): boolean {
  const base = mime.trim().toLowerCase().split(';')[0].trim();
  return (
    base === 'audio/webm' ||
    base === 'audio/ogg' ||
    base === 'audio/mp4' ||
    base === 'audio/mpeg'
  );
}

export function isVideoMime(mime: string): boolean {
  const base = mime.trim().toLowerCase().split(';')[0].trim();
  return base === 'video/mp4' || base === 'video/webm';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatCallDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function isMessageExpired(expiresAt: string | null | undefined, now = new Date()): boolean {
  if (!expiresAt) return false;
  const ts = new Date(expiresAt).getTime();
  if (Number.isNaN(ts)) return false;
  return ts <= now.getTime();
}

export function formatRemainingTime(expiresAt: string, now = new Date()): string {
  const diffMs = new Date(expiresAt).getTime() - now.getTime();
  if (Number.isNaN(diffMs) || diffMs <= 0) return 'Kedaluwarsa';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${Math.max(1, mins)} mnt lagi`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours} jam lagi`;
  const days = Math.floor(hours / 24);
  return `${days} hari lagi`;
}

export function formatDisappearingLabel(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return 'Mati';
  if (seconds === 86400) return '24 jam';
  if (seconds === 604800) return '7 hari';
  if (seconds === 7776000) return '90 hari';
  if (seconds < 3600) return `${Math.round(seconds / 60)} menit`;
  return `${Math.round(seconds / 3600)} jam`;
}

export function getWallpaperClasses(wallpaper: string | null | undefined): string {
  switch (wallpaper) {
    case 'sand':
      return 'bg-[#f6f1e7] dark:bg-[#191612]';
    case 'teal':
      return 'bg-[#eaf5f3] dark:bg-[#0d1c1c]';
    case 'grid':
      return 'chat-wallpaper-grid bg-[#f3f6f7] dark:bg-[#0f171b]';
    case 'clean':
    default:
      return 'bg-[#f4f6f5] dark:bg-[#0d1417]';
  }
}

export function getFontSizeClass(fontSize: string | null | undefined): string {
  switch (fontSize) {
    case 'small':
      return 'text-[12.5px] leading-[1.45]';
    case 'large':
      return 'text-[15.5px] leading-[1.55]';
    case 'normal':
    default:
      return 'text-[13.5px] leading-[1.5]';
  }
}

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'strike'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; value: string; href: string };

export interface FormattedLine {
  kind: 'normal' | 'quote' | 'bullet';
  tokens: InlineToken[];
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Safely parses WhatsApp-style inline formatting (*bold*, _italic_, ~strike~, `mono`, URLs)
 * into plain tokens so React renders elements without any dangerouslySetInnerHTML.
 */
export function parseInlineTokens(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /(https?:\/\/[^\s<>()]+|`[^`\n]+`|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: line.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      const cleaned = raw.replace(/[.,;:!?)]+$/, '');
      const trailing = raw.slice(cleaned.length);
      if (isSafeHttpUrl(cleaned)) {
        tokens.push({ type: 'link', value: cleaned, href: cleaned });
      } else {
        tokens.push({ type: 'text', value: cleaned });
      }
      if (trailing) tokens.push({ type: 'text', value: trailing });
    } else if (raw.startsWith('`') && raw.endsWith('`') && raw.length > 2) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('*') && raw.endsWith('*') && raw.length > 2) {
      tokens.push({ type: 'bold', value: raw.slice(1, -1) });
    } else if (raw.startsWith('_') && raw.endsWith('_') && raw.length > 2) {
      tokens.push({ type: 'italic', value: raw.slice(1, -1) });
    } else if (raw.startsWith('~') && raw.endsWith('~') && raw.length > 2) {
      tokens.push({ type: 'strike', value: raw.slice(1, -1) });
    } else {
      tokens.push({ type: 'text', value: raw });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'text', value: line.slice(lastIndex) });
  }
  return tokens.length > 0 ? tokens : [{ type: 'text', value: '' }];
}

export function parseFormattedLines(text: string): FormattedLine[] {
  return text.split('\n').map((rawLine) => {
    if (/^>\s?/.test(rawLine)) {
      return {
        kind: 'quote',
        tokens: parseInlineTokens(rawLine.replace(/^>\s?/, '')),
      };
    }
    if (/^[-•]\s+/.test(rawLine)) {
      return {
        kind: 'bullet',
        tokens: parseInlineTokens(rawLine.replace(/^[-•]\s+/, '')),
      };
    }
    return {
      kind: 'normal',
      tokens: parseInlineTokens(rawLine),
    };
  });
}

export function buildDmKey(userIdA: number, userIdB: number): string {
  const [low, high] = userIdA < userIdB ? [userIdA, userIdB] : [userIdB, userIdA];
  return `${low}-${high}`;
}

export type ReadReceiptStatus = 'sending' | 'failed' | 'sent' | 'read';

export interface ReadReceiptReader {
  id: number;
  displayName: string;
  lastReadAt: string;
}

export interface ReadReceiptInfo {
  status: ReadReceiptStatus;
  readers: ReadReceiptReader[];
  summary: string;
  shortLabel: string;
}

export function isMessageReadByOthers(
  messageCreatedAt: string,
  senderId: number,
  members: Array<{ id: number; lastReadAt?: string | null }>,
): boolean {
  const msgTime = new Date(messageCreatedAt).getTime();
  if (Number.isNaN(msgTime)) return false;
  return members.some((m) => {
    if (m.id === senderId || !m.lastReadAt) return false;
    const readTime = new Date(m.lastReadAt).getTime();
    return !Number.isNaN(readTime) && readTime >= msgTime;
  });
}

export function getReadReceiptInfo(
  message: { id: number; createdAt: string; pending?: boolean; failed?: boolean },
  senderId: number,
  members: Array<{ id: number; displayName: string; lastReadAt?: string | null }>,
): ReadReceiptInfo {
  if (message.failed) {
    return { status: 'failed', readers: [], summary: 'Gagal terkirim', shortLabel: 'Gagal' };
  }
  if (message.pending || message.id <= 0) {
    return { status: 'sending', readers: [], summary: 'Mengirim...', shortLabel: 'Mengirim' };
  }

  const msgTime = new Date(message.createdAt).getTime();
  const readers: ReadReceiptReader[] = [];
  if (!Number.isNaN(msgTime)) {
    for (const m of members) {
      if (m.id === senderId || !m.lastReadAt) continue;
      const readTime = new Date(m.lastReadAt).getTime();
      if (!Number.isNaN(readTime) && readTime >= msgTime) {
        readers.push({ id: m.id, displayName: m.displayName, lastReadAt: m.lastReadAt });
      }
    }
  }
  readers.sort((a, b) => a.displayName.localeCompare(b.displayName));

  if (readers.length === 0) {
    return { status: 'sent', readers, summary: 'Terkirim', shortLabel: 'Terkirim' };
  }

  const summary =
    readers.length === 1
      ? `Dibaca oleh ${readers[0].displayName}`
      : readers.length === 2
        ? `Dibaca oleh ${readers[0].displayName} & ${readers[1].displayName}`
        : `Dibaca oleh ${readers[0].displayName} & ${readers.length - 1} lainnya`;

  return { status: 'read', readers, summary, shortLabel: 'Dibaca' };
}

export function toggleReactionSummary(
  current: ReactionSummary[] | undefined,
  emoji: string,
  userId: number,
): ReactionSummary[] {
  const list = (current ?? []).map((r) => ({ ...r, userIds: [...r.userIds] }));
  const idx = list.findIndex((r) => r.emoji === emoji);
  if (idx === -1) {
    return [...list, { emoji, count: 1, userIds: [userId] }];
  }
  const entry = list[idx];
  const hasUser = entry.userIds.includes(userId);
  if (hasUser) {
    const nextUsers = entry.userIds.filter((id) => id !== userId);
    if (nextUsers.length === 0) {
      list.splice(idx, 1);
    } else {
      list[idx] = { emoji, count: nextUsers.length, userIds: nextUsers };
    }
  } else {
    const nextUsers = [...entry.userIds, userId];
    list[idx] = { emoji, count: nextUsers.length, userIds: nextUsers };
  }
  return list;
}

/**
 * Normalizes Indonesian and international phone numbers to E.164 format.
 */
export function normalizePhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  if (hasPlus) {
    return `+${digits}`;
  }
  if (digits.startsWith('00')) {
    return `+${digits.slice(2)}`;
  }
  if (digits.startsWith('0')) {
    return `+62${digits.slice(1)}`;
  }
  if (digits.startsWith('62')) {
    return `+${digits}`;
  }
  if (digits.startsWith('8')) {
    return `+62${digits}`;
  }
  return `+${digits}`;
}

export function isValidPhoneNumber(raw: string): boolean {
  const normalized = normalizePhoneNumber(raw);
  return /^\+[1-9]\d{7,14}$/.test(normalized);
}

export function maskPhoneNumber(phone: string): string {
  const clean = phone.trim();
  if (clean.length < 7) return clean;
  const start = clean.slice(0, Math.min(6, clean.length - 4));
  const end = clean.slice(-4);
  return `${start} •••• ${end}`;
}

export function slugifyRoomName(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 48);
  return slug || 'ruang';
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function getAvatarColorClass(seed: string | number): string {
  const palette = [
    'bg-teal-700 text-white',
    'bg-sky-700 text-white',
    'bg-indigo-700 text-white',
    'bg-slate-700 text-white',
    'bg-emerald-700 text-white',
    'bg-amber-700 text-white',
    'bg-rose-700 text-white',
    'bg-cyan-700 text-white',
  ];
  const str = String(seed);
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return palette[Math.abs(hash) % palette.length];
}

export function formatTypingIndicator(users: TypingUser[]): string {
  if (users.length === 0) return '';
  if (users.length === 1) {
    return `${users[0].displayName} sedang mengetik...`;
  }
  if (users.length === 2) {
    return `${users[0].displayName} dan ${users[1].displayName} sedang mengetik...`;
  }
  return `${users[0].displayName}, ${users[1].displayName}, dan ${users.length - 2} lainnya sedang mengetik...`;
}

export function reconcileIncomingMessage(
  existing: ChatMessage[],
  incoming: ChatMessage,
): ChatMessage[] {
  const byIdIndex = existing.findIndex((m) => m.id > 0 && m.id === incoming.id);
  if (byIdIndex >= 0) {
    const next = [...existing];
    next[byIdIndex] = { ...incoming, pending: false, failed: false };
    return next;
  }

  if (incoming.clientTempId) {
    const byTempIndex = existing.findIndex(
      (m) => m.clientTempId && m.clientTempId === incoming.clientTempId,
    );
    if (byTempIndex >= 0) {
      const next = [...existing];
      next[byTempIndex] = { ...incoming, pending: false, failed: false };
      return next;
    }
  }

  return [...existing, { ...incoming, pending: false, failed: false }];
}

export function formatDateHeading(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);

  if (diffDays === 0) return 'Hari Ini';
  if (diffDays === 1) return 'Kemarin';

  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

export function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatRoomTimestamp(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);

  if (diffDays === 0) return formatMessageTime(iso);
  if (diffDays === 1) return 'Kemarin';
  if (diffDays < 7) {
    return date.toLocaleDateString('id-ID', { weekday: 'short' });
  }
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: '2-digit',
  });
}

export function groupMessagesForDisplay(
  messages: ChatMessage[],
  now = new Date(),
): MessageGroup[] {
  const groups: MessageGroup[] = [];

  for (const msg of messages) {
    const d = new Date(msg.createdAt);
    const dateKey = Number.isNaN(d.getTime())
      ? 'unknown'
      : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    let group = groups[groups.length - 1];
    if (!group || group.dateKey !== dateKey) {
      group = {
        dateKey,
        dateLabel: formatDateHeading(msg.createdAt, now),
        clusters: [],
      };
      groups.push(group);
    }

    const lastCluster = group.clusters[group.clusters.length - 1];
    const lastMsgInCluster = lastCluster?.messages[lastCluster.messages.length - 1];
    const gapMs =
      lastMsgInCluster && !Number.isNaN(d.getTime())
        ? d.getTime() - new Date(lastMsgInCluster.createdAt).getTime()
        : Number.POSITIVE_INFINITY;

    if (lastCluster && lastCluster.senderId === msg.sender.id && gapMs <= 5 * 60 * 1000) {
      lastCluster.messages.push(msg);
    } else {
      group.clusters.push({
        senderId: msg.sender.id,
        sender: msg.sender,
        messages: [msg],
      });
    }
  }

  return groups;
}
