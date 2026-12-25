import {
  Archive,
  BellOff,
  Bookmark,
  Hash,
  KeyRound,
  Lock,
  MessageCirclePlus,
  Moon,
  Pin,
  Plus,
  Search,
  Star,
  Sun,
} from 'lucide-react';
import type { ChatFilter, RoomSummary, UserProfile } from '../types/chat';
import {
  formatRoomTimestamp,
  formatTypingIndicator,
  type TypingUser,
} from '../utils/chatLogic';
import type { ThemeMode } from '../utils/theme';
import { Avatar } from './Avatar';

const FILTERS: Array<{ key: ChatFilter; label: string }> = [
  { key: 'all', label: 'Semua' },
  { key: 'unread', label: 'Belum Dibaca' },
  { key: 'groups', label: 'Grup' },
  { key: 'direct', label: 'Pribadi' },
  { key: 'favorites', label: 'Favorit' },
  { key: 'archived', label: 'Arsip' },
  { key: 'locked', label: 'Terkunci' },
];

interface RoomSidebarProps {
  user: UserProfile;
  rooms: RoomSummary[];
  activeRoomId: number | null;
  searchQuery: string;
  filter: ChatFilter;
  typingByRoom: Record<number, TypingUser[]>;
  onlineUserIds: number[];
  loadingRooms: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSearchChange: (q: string) => void;
  onFilterChange: (f: ChatFilter) => void;
  onSelectRoom: (room: RoomSummary) => void;
  onOpenCreateRoom: () => void;
  onOpenJoinRoom: () => void;
  onOpenNewDm: () => void;
  onOpenSelfChat: () => void;
  onOpenGlobalSearch: () => void;
}

export function RoomSidebar({
  user,
  rooms,
  activeRoomId,
  searchQuery,
  filter,
  typingByRoom,
  onlineUserIds,
  loadingRooms,
  theme,
  onToggleTheme,
  onSearchChange,
  onFilterChange,
  onSelectRoom,
  onOpenCreateRoom,
  onOpenJoinRoom,
  onOpenNewDm,
  onOpenSelfChat,
  onOpenGlobalSearch,
}: RoomSidebarProps) {
  const onlineSet = new Set(onlineUserIds);
  const q = searchQuery.trim().toLowerCase();

  const filteredRooms = rooms
    .filter((r) => {
      if (filter === 'archived') return Boolean(r.isArchived);
      if (filter === 'locked') return Boolean(r.isLocked);
      if (r.isArchived && filter !== 'all') return false;
      if (r.isArchived && filter === 'all') return false;
      if (r.isLocked && filter !== 'all') return false;
      if (filter === 'unread') return r.unreadCount > 0;
      if (filter === 'groups') return !r.isDirect && !r.isSelfChat;
      if (filter === 'direct') return r.isDirect;
      if (filter === 'favorites') return Boolean(r.isFavorite);
      return true;
    })
    .filter((r) => {
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

  const renderRoomItem = (room: RoomSummary) => {
    const isActive = room.id === activeRoomId;
    const typingUsers = typingByRoom[room.id] ?? [];
    const typingLabel = formatTypingIndicator(typingUsers);
    const previewTime = room.lastMessage ? formatRoomTimestamp(room.lastMessage.createdAt) : '';

    return (
      <button
        key={room.id}
        type="button"
        aria-current={isActive ? 'true' : undefined}
        onClick={() => onSelectRoom(room)}
        className={`relative w-full flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-all duration-150 cursor-pointer ${
          isActive
            ? 'ios-accent-soft text-black dark:text-white'
            : 'text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
        }`}
      >
        {room.isSelfChat ? (
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full ios-accent-bg text-white shadow-xs">
            <Bookmark className="h-5 w-5" />
          </span>
        ) : room.isDirect && room.dmPartner ? (
          <div className="shrink-0">
            <Avatar
              name={room.dmPartner.displayName}
              avatarUrl={room.dmPartner.avatarUrl}
              seed={room.dmPartner.uid}
              size="lg"
              online={onlineSet.has(room.dmPartner.id)}
            />
          </div>
        ) : (
          <span
            aria-hidden="true"
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
              isActive
                ? 'ios-accent-bg text-white'
                : 'bg-[#E9E9EB] dark:bg-[#2C2C2E] text-[#3C3C43] dark:text-[#EBEBF5]'
            }`}
          >
            {room.isPrivate ? <Lock className="h-4.5 w-4.5" /> : <Hash className="h-5 w-5" />}
          </span>
        )}

        <div className="min-w-0 flex-1 border-b border-black/[0.06] dark:border-white/[0.07] pb-2.5 -mb-2.5 self-stretch flex flex-col justify-center">
          <div className="flex items-baseline justify-between gap-2">
            <span className={`truncate text-[15.5px] tracking-[-0.015em] ${isActive || room.unreadCount > 0 ? 'font-semibold text-black dark:text-white' : 'font-semibold text-black/90 dark:text-white/95'}`}>
              {room.name}
            </span>
            {previewTime && (
              <span className={`shrink-0 text-[12px] font-mono tabular-nums ${room.unreadCount > 0 && !isActive ? 'ios-accent-text font-medium' : 'text-[#8E8E93]'}`}>
                {previewTime}
              </span>
            )}
          </div>

          <div className="mt-0.5 flex items-center justify-between gap-2">
            {typingLabel ? (
              <span className="truncate text-[13px] font-medium ios-accent-text">{typingLabel}</span>
            ) : room.isLocked ? (
              <span className="inline-flex items-center gap-1 text-[13px] text-[#8E8E93]">
                <Lock className="h-3 w-3" /> Obrolan terkunci
              </span>
            ) : room.lastMessage ? (
              <span className="truncate text-[13.5px] text-[#8E8E93] dark:text-[#98989D] leading-snug">
                <span className="font-medium text-[#3C3C43]/80 dark:text-[#EBEBF5]/80">
                  {room.lastMessage.senderId === user.id ? 'Anda' : room.lastMessage.senderName.split(' ')[0]}:
                </span>{' '}
                {room.lastMessage.body}
              </span>
            ) : (
              <span className="truncate text-[13px] text-[#AEAEB2] dark:text-[#636366]">Belum ada pesan</span>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              {room.isFavorite && <Star className="h-3.5 w-3.5 text-[#FF9500] fill-[#FF9500]" />}
              {room.isMuted && <BellOff className="h-3.5 w-3.5 text-[#8E8E93]" />}
              {room.isPinned && <Pin className="h-3.5 w-3.5 ios-accent-text" />}
              {room.unreadCount > 0 && !isActive && (
                <span className="inline-flex min-w-[20px] h-5 items-center justify-center rounded-full ios-accent-bg px-1.5 text-[11px] font-mono font-semibold tabular-nums text-white">
                  {room.unreadCount > 99 ? '99+' : room.unreadCount}
                </span>
              )}
            </div>
          </div>
        </div>
      </button>
    );
  };

  return (
    <aside
      aria-label="Daftar obrolan"
      className="flex h-full w-full lg:w-[320px] xl:w-[348px] shrink-0 flex-col border-r border-black/[0.08] dark:border-white/[0.1] bg-[#FFFFFF] dark:bg-[#000000]"
    >
      {/* iOS Large Title Navigation Bar */}
      <div className="ios-glass flex flex-col px-4 pt-3 pb-2.5 shrink-0 border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[28px] font-bold tracking-[-0.03em] text-black dark:text-white leading-none">
            Obrolan
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              title="Pencarian global"
              aria-label="Pencarian global"
              className="inline-flex lg:hidden h-8.5 w-8.5 items-center justify-center rounded-full bg-black/[0.05] dark:bg-white/[0.1] ios-accent-text cursor-pointer"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onOpenSelfChat}
              title="Catatan Saya"
              aria-label="Buka Catatan Saya"
              className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full bg-black/[0.05] dark:bg-white/[0.1] ios-accent-text hover:bg-black/[0.09] dark:hover:bg-white/[0.16] cursor-pointer"
            >
              <Bookmark className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
              aria-label="Ubah tema"
              className="inline-flex lg:hidden h-8.5 w-8.5 items-center justify-center rounded-full bg-black/[0.05] dark:bg-white/[0.1] ios-accent-text cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenNewDm}
              title="Pesan pribadi baru"
              aria-label="Mulai obrolan pribadi baru"
              className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full bg-black/[0.05] dark:bg-white/[0.1] ios-accent-text hover:bg-black/[0.09] dark:hover:bg-white/[0.16] cursor-pointer"
            >
              <MessageCirclePlus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onOpenJoinRoom}
              title="Gabung dengan kode"
              aria-label="Gabung ruang dengan kode"
              className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full bg-black/[0.05] dark:bg-white/[0.1] ios-accent-text hover:bg-black/[0.09] dark:hover:bg-white/[0.16] cursor-pointer"
            >
              <KeyRound className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onOpenCreateRoom}
              title="Buat grup baru"
              aria-label="Buat ruang chat baru"
              className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full ios-accent-bg text-white shadow-xs active:scale-95 transition-transform cursor-pointer"
            >
              <Plus className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Authentic iOS Spotlight-style Search Bar */}
        <div className="relative mt-1">
          <Search className="h-4 w-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Cari ruang obrolan"
            placeholder="Cari"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full h-9 rounded-[10px] bg-[#767680]/[0.12] dark:bg-[#767680]/[0.28] pl-9 pr-3 text-[15px] text-black dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-black/10 dark:focus:ring-white/20"
          />
        </div>

        {/* Interactive Filter Segmented Pills */}
        <div className="relative mt-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pr-6 no-scrollbar">
            {FILTERS.map((f) => {
              const active = filter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => onFilterChange(f.key)}
                  className={`whitespace-nowrap shrink-0 rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-all cursor-pointer ${
                    active
                      ? 'ios-accent-bg text-white shadow-xs'
                      : 'bg-[#767680]/[0.1] dark:bg-[#2C2C2E] text-[#3C3C43] dark:text-[#EBEBF5] hover:bg-[#767680]/[0.18]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-white/95 dark:from-[#000000] to-transparent"
          />
        </div>
      </div>

      {/* Chat List */}
      <nav aria-label="Ruang obrolan" className="flex-1 overflow-y-auto chat-scrollbar px-2 py-2 space-y-0.5">
        {loadingRooms ? (
          <div className="space-y-2 p-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-3 rounded-xl p-2 animate-pulse">
                <div className="h-11 w-11 rounded-full bg-black/[0.06] dark:bg-white/[0.08] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/3 rounded bg-black/[0.08] dark:bg-white/[0.1]" />
                  <div className="h-3 w-4/5 rounded bg-black/[0.05] dark:bg-white/[0.06]" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="px-4 py-12 text-center space-y-1.5">
            {filter === 'archived' && <Archive className="h-7 w-7 mx-auto text-[#C7C7CC] dark:text-[#48484A] mb-1" />}
            {filter === 'locked' && <Lock className="h-7 w-7 mx-auto text-[#C7C7CC] dark:text-[#48484A] mb-1" />}
            <p className="text-[15px] font-semibold text-black dark:text-white">
              Tidak ada obrolan
            </p>
            <p className="text-[13px] text-[#8E8E93]">
              Ubah filter atau mulai percakapan baru.
            </p>
          </div>
        ) : (
          filteredRooms.map(renderRoomItem)
        )}
      </nav>
    </aside>
  );
}
