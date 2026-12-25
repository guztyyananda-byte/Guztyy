import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  CheckSquare,
  CircleDashed,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Forward,
  Hash,
  Info,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  MessageSquare,
  MessageSquareText,
  Moon,
  MoreHorizontal,
  Pencil,
  Phone,
  Pin,
  Reply,
  Search,
  Settings,
  SlidersHorizontal,
  SmilePlus,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { authFetch, getActiveAuthToken } from '../lib/firebase';
import type {
  ChatFilter,
  DirectoryUser,
  GroupEventDTO,
  NavTab,
  PollDTO,
  RoomMember,
  RoomSummary,
  UserPrivacySettingsDTO,
  UserProfile,
  WsConnectionState,
} from '../types/chat';
import {
  formatDisappearingLabel,
  formatMessageTime,
  formatTypingIndicator,
  getFontSizeClass,
  getReadReceiptInfo,
  getWallpaperClasses,
  groupMessagesForDisplay,
  reconcileIncomingMessage,
  toggleReactionSummary,
  type ChatMessage,
  type ReactionSummary,
  type TypingUser,
} from '../utils/chatLogic';
import { showBrowserNotification } from '../utils/notifications';
import {
  loadSoundPreferences,
  playIncomingSound,
  playSentSound,
  saveSoundPreferences,
  type SoundPreferences,
} from '../utils/sound';
import {
  buildAudioConstraints,
  loadAudioDevicePreferences,
  saveAudioDevicePreferences,
  type AudioDevicePreferences,
} from '../utils/audioDevices';
import {
  applyIosPreferencesToDom,
  getIosBubbleShapeClass,
  getIosFontClass,
  getIosWallpaperClasses,
  loadIosPreferences,
  saveIosPreferences,
  triggerHaptic,
  type IosClientPreferences,
} from '../utils/iosPreferences';
import { resolveEffectiveTheme, type ThemeMode } from '../utils/theme';
import { AiAssistantModal } from './AiAssistantModal';
import { AttachmentView } from './AttachmentView';
import { AudioSettingsDrawer } from './AudioSettingsDrawer';
import { Avatar } from './Avatar';
import { CallOverlay, type ActiveCallSession } from './CallOverlay';
import { CallsView } from './CallsView';
import {
  AppLockOverlay,
  MessageInfoModal,
  StarredMessagesModal,
} from './IosMessageModals';
import { MessageContextMenu } from './MessageContextMenu';
import {
  ChatLockPinModal,
  ForwardModal,
  GlobalSearchModal,
  ViewOnceModal,
} from './ChatActionModals';
import { CommunitiesView } from './CommunitiesView';
import { FormattedText } from './FormattedText';
import { MessageComposer } from './MessageComposer';
import { NewDmModal } from './NewDmModal';
import {
  CreateEventModal,
  CreatePollModal,
  EventCard,
  PollCard,
} from './PollAndEventCards';
import { LocationView } from './LocationView';
import { QuickReactionBar } from './QuickReactionBar';
import { ReadReceipt } from './ReadReceipt';
import { RoomInfoDrawer } from './RoomInfoDrawer';
import {
  CreateRoomModal,
  EditRoomModal,
  JoinRoomModal,
  ProfileModal,
} from './RoomModals';
import { RoomSidebar } from './RoomSidebar';
import { SettingsView } from './SettingsView';
import { SoundMenu } from './SoundMenu';
import { UpdatesView } from './UpdatesView';

interface ChatWorkspaceProps {
  user: UserProfile;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSetTheme: (theme: ThemeMode) => void;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

export function ChatWorkspace({
  user,
  theme,
  onToggleTheme,
  onSetTheme,
  onUserUpdated,
  onLogout,
}: ChatWorkspaceProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<NavTab>('chats');
  const [chatFilter, setChatFilter] = useState<ChatFilter>('all');
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [activeRoomId, setActiveRoomId] = useState<number | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [userSettings, setUserSettings] = useState<UserPrivacySettingsDTO | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pinnedMessages, setPinnedMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<number[]>([]);
  const [typingByRoom, setTypingByRoom] = useState<Record<number, TypingUser[]>>({});
  const [wsState, setWsState] = useState<WsConnectionState>('connecting');

  // Message interaction states
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<number | null>(null);
  const [reactionBurst, setReactionBurst] = useState<{ msgId: number; emoji: string; key: number } | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);

  // In-room message search (with optional date)
  const [msgSearchOpen, setMsgSearchOpen] = useState(false);
  const [msgSearchQuery, setMsgSearchQuery] = useState('');
  const [msgSearchDate, setMsgSearchDate] = useState('');
  const [msgSearchResults, setMsgSearchResults] = useState<ChatMessage[]>([]);
  const [msgSearching, setMsgSearching] = useState(false);

  // Popovers & modals
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [soundPrefs, setSoundPrefs] = useState<SoundPreferences>(() => loadSoundPreferences());
  const [soundMenuOpen, setSoundMenuOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editRoomModalOpen, setEditRoomModalOpen] = useState(false);
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [newDmModalOpen, setNewDmModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [forwardMsgId, setForwardMsgId] = useState<number | null>(null);
  const [lockedRoomPrompt, setLockedRoomPrompt] = useState<RoomSummary | null>(null);
  const [unlockedRoomIds, setUnlockedRoomIds] = useState<number[]>([]);
  const [viewOncePayload, setViewOncePayload] = useState<{
    body?: string;
    attachmentName?: string | null;
    attachmentMime?: string | null;
    attachmentData?: string | null;
  } | null>(null);

  // iOS theme, long-press context menu, multi-select, and app lock states
  const [iosPrefs, setIosPrefs] = useState<IosClientPreferences>(() => loadIosPreferences());
  const [appLocked, setAppLocked] = useState<boolean>(
    () => Boolean(loadIosPreferences().appLockEnabled && user.hasChatLockPin),
  );
  const [contextMenuMsg, setContextMenuMsg] = useState<ChatMessage | null>(null);
  const [pressingMsgId, setPressingMsgId] = useState<number | null>(null);
  const [infoModalMsg, setInfoModalMsg] = useState<ChatMessage | null>(null);
  const [starredModalOpen, setStarredModalOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<number[]>([]);
  const [bulkForwardIds, setBulkForwardIds] = useState<number[] | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef(false);
  const iosPrefsRef = useRef(iosPrefs);

  // WebRTC call state & audio device preferences
  const [audioPrefs, setAudioPrefs] = useState<AudioDevicePreferences>(() =>
    loadAudioDevicePreferences(),
  );
  const [audioSettingsOpen, setAudioSettingsOpen] = useState(false);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [callNotice, setCallNotice] = useState<string | null>(null);

  const audioPrefsRef = useRef(audioPrefs);
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<ActiveCallSession | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);

  const activeRoomIdRef = useRef<number | null>(null);
  const roomsRef = useRef<RoomSummary[]>([]);
  const userIdRef = useRef(user.id);
  const soundPrefsRef = useRef(soundPrefs);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);
  const messageEndRef = useRef<HTMLDivElement>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2400);
  }, []);

  useEffect(() => {
    activeRoomIdRef.current = activeRoomId;
  }, [activeRoomId]);

  useEffect(() => {
    roomsRef.current = rooms;
  }, [rooms]);

  useEffect(() => {
    userIdRef.current = user.id;
  }, [user.id]);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    soundPrefsRef.current = soundPrefs;
    saveSoundPreferences(soundPrefs);
  }, [soundPrefs]);

  useEffect(() => {
    audioPrefsRef.current = audioPrefs;
    saveAudioDevicePreferences(audioPrefs);
  }, [audioPrefs]);

  useEffect(() => {
    iosPrefsRef.current = iosPrefs;
    saveIosPreferences(iosPrefs);
    applyIosPreferencesToDom(iosPrefs);
  }, [iosPrefs]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    };
  }, []);

  // Load appearance/privacy settings once
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await authFetch('/api/settings');
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          settings?: UserPrivacySettingsDTO;
          profile?: { hasTwoFactorPin?: boolean; hasChatLockPin?: boolean };
        };
        if (data.settings) {
          setUserSettings(data.settings);
          if (data.settings.themePreference === 'dark' || data.settings.themePreference === 'light') {
            onSetTheme(data.settings.themePreference);
          }
        }
        if (data.profile) {
          onUserUpdated({
            ...user,
            hasTwoFactorPin: data.profile.hasTwoFactorPin,
            hasChatLockPin: data.profile.hasChatLockPin,
          });
        }
      } catch {
        // non-blocking
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cleanupCallMedia = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    pendingIceRef.current = [];
    pendingOfferRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setCallNotice(null);
  }, []);

  const createPeerConnection = useCallback((partnerId: number, callId: number | null) => {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    pc.onicecandidate = (ev) => {
      if (ev.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'call:ice',
            targetUserId: partnerId,
            callId,
            candidate: ev.candidate.toJSON(),
          }),
        );
      }
    };
    pc.ontrack = (ev) => {
      const [stream] = ev.streams;
      if (stream) setRemoteStream(stream);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
      } else if (pc.connectionState === 'failed') {
        setCallNotice('Koneksi peer terputus. Jaringan lintas NAT mungkin membutuhkan server TURN.');
      }
    };
    pcRef.current = pc;
    return pc;
  }, []);

  const acquireLocalMedia = useCallback(async (callType: 'voice' | 'video') => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCallNotice('Browser tidak mendukung akses mikrofon/kamera. Sinyal panggilan tetap dikirim.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: buildAudioConstraints(audioPrefsRef.current.microphoneId),
        video: callType === 'video',
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      return stream;
    } catch {
      setCallNotice('Izin mikrofon/kamera ditolak atau perangkat tidak tersedia.');
      return null;
    }
  }, []);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) ?? null,
    [rooms, activeRoomId],
  );

  const totalUnreadCount = useMemo(
    () => rooms.reduce((sum, r) => (r.isArchived ? sum : sum + (r.unreadCount || 0)), 0),
    [rooms],
  );

  const messageGroups = useMemo(() => groupMessagesForDisplay(messages), [messages]);
  const lastOutgoingMsgKey = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].sender.id === user.id) {
        return messages[i].clientTempId || String(messages[i].id);
      }
    }
    return null;
  }, [messages, user.id]);

  const activeTypingUsers = useMemo(
    () =>
      activeRoomId
        ? (typingByRoom[activeRoomId] ?? []).filter((t) => t.id !== user.id)
        : [],
    [typingByRoom, activeRoomId, user.id],
  );

  const activeTypingLabel = formatTypingIndicator(activeTypingUsers);
  const latestPinned = pinnedMessages[0] ?? null;

  const isAdminOnlyBlocked = Boolean(
    activeRoom &&
      activeRoom.adminOnly &&
      !activeRoom.isDirect &&
      !activeRoom.isSelfChat &&
      activeRoom.createdById !== user.id &&
      activeRoom.myRole !== 'owner' &&
      activeRoom.myRole !== 'admin',
  );

  const scrollToBottom = useCallback((smooth = true) => {
    window.requestAnimationFrame(() => {
      messageEndRef.current?.scrollIntoView({
        behavior: smooth ? 'smooth' : 'auto',
        block: 'end',
      });
    });
  }, []);

  const jumpToMessage = useCallback((messageId: number) => {
    const el = document.getElementById(`chat-msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(messageId);
      window.setTimeout(() => {
        setHighlightedMsgId((cur) => (cur === messageId ? null : cur));
      }, 1900);
    }
  }, []);

  const fetchRooms = useCallback(async (selectFirstIfEmpty = false) => {
    try {
      setErrorBanner(null);
      const res = await authFetch('/api/rooms');
      const data = (await res.json()) as {
        rooms?: RoomSummary[];
        onlineUserIds?: number[];
        error?: string;
      };
      if (!res.ok || !data.rooms) {
        setErrorBanner(data.error || 'Gagal memuat daftar ruang.');
        return;
      }
      setRooms(data.rooms);
      if (data.onlineUserIds) setOnlineUserIds(data.onlineUserIds);
      if (selectFirstIfEmpty && !activeRoomIdRef.current && data.rooms.length > 0) {
        const firstUnlocked = data.rooms.find((r) => !r.isLocked && !r.isArchived) ?? data.rooms[0];
        if (!firstUnlocked.isLocked) {
          setActiveRoomId(firstUnlocked.id);
        }
      }
    } catch {
      setErrorBanner('Tidak dapat memuat daftar ruang. Periksa koneksi Anda.');
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  const fetchRoomDetails = useCallback(
    async (roomId: number) => {
      setLoadingMessages(true);
      setErrorBanner(null);
      setReplyTo(null);
      setEditingMsgId(null);
      setReactionPickerMsgId(null);
      setMsgSearchOpen(false);
      setMsgSearchQuery('');
      setMsgSearchDate('');
      setMsgSearchResults([]);
      setSelectMode(false);
      setSelectedMsgIds([]);
      setContextMenuMsg(null);
      try {
        const res = await authFetch(`/api/rooms/${roomId}/messages`);
        const data = (await res.json()) as {
          messages?: ChatMessage[];
          members?: RoomMember[];
          pinnedMessages?: ChatMessage[];
          onlineUserIds?: number[];
          error?: string;
        };
        if (!res.ok) {
          setErrorBanner(data.error || 'Gagal memuat pesan ruang ini.');
          return;
        }
        if (activeRoomIdRef.current === roomId) {
          setMessages(data.messages ?? []);
          setMembers(data.members ?? []);
          setPinnedMessages(data.pinnedMessages ?? []);
          if (data.onlineUserIds) setOnlineUserIds(data.onlineUserIds);
          setRooms((prev) =>
            prev.map((r) => (r.id === roomId ? { ...r, unreadCount: 0 } : r)),
          );
          scrollToBottom(false);
        }
      } catch {
        setErrorBanner('Gagal memuat riwayat pesan.');
      } finally {
        if (activeRoomIdRef.current === roomId) {
          setLoadingMessages(false);
        }
      }
    },
    [scrollToBottom],
  );

  useEffect(() => {
    void fetchRooms(true);
  }, [fetchRooms]);

  useEffect(() => {
    if (!activeRoomId) return;
    void fetchRoomDetails(activeRoomId);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'room:join', roomId: activeRoomId }));
    }
  }, [activeRoomId, fetchRoomDetails]);

  // Debounced in-room search (supports optional date filter)
  useEffect(() => {
    if (!msgSearchOpen || !activeRoomId) return;
    const q = msgSearchQuery.trim();
    const d = msgSearchDate.trim();
    if (!q && !d) {
      setMsgSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setMsgSearching(true);
      try {
        const url = d
          ? `/api/rooms/${activeRoomId}/search-date?q=${encodeURIComponent(q)}&date=${encodeURIComponent(d)}`
          : `/api/rooms/${activeRoomId}/search?q=${encodeURIComponent(q)}`;
        const res = await authFetch(url);
        const data = (await res.json()) as { results?: ChatMessage[] };
        if (res.ok && data.results) setMsgSearchResults(data.results);
      } finally {
        setMsgSearching(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [msgSearchOpen, msgSearchQuery, msgSearchDate, activeRoomId]);

  // WebSocket lifecycle (includes polls, events, view-once, and WebRTC signaling)
  useEffect(() => {
    unmountedRef.current = false;

    const connect = async () => {
      if (unmountedRef.current) return;
      const token = await getActiveAuthToken();
      if (!token || unmountedRef.current) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      setWsState((prev) => (prev === 'connected' ? 'connected' : 'connecting'));

      socket.onopen = () => {
        if (unmountedRef.current) {
          socket.close();
          return;
        }
        socket.send(JSON.stringify({ type: 'auth', token }));
      };

      socket.onmessage = (event) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = typeof data['type'] === 'string' ? data['type'] : '';

        if (type === 'auth:ok') {
          reconnectAttemptRef.current = 0;
          setWsState('connected');
          const onlineIds = data['onlineUserIds'];
          if (Array.isArray(onlineIds)) {
            setOnlineUserIds(onlineIds.filter((n): n is number => typeof n === 'number'));
          }
          if (activeRoomIdRef.current) {
            socket.send(JSON.stringify({ type: 'room:join', roomId: activeRoomIdRef.current }));
          }
          return;
        }

        if (type === 'presence:update') {
          const onlineIds = data['onlineUserIds'];
          if (Array.isArray(onlineIds)) {
            setOnlineUserIds(onlineIds.filter((n): n is number => typeof n === 'number'));
          }
          return;
        }

        if (type === 'room:members_updated') {
          const roomId = Number(data['roomId']);
          const nextMembers = data['members'];
          if (Array.isArray(nextMembers)) {
            if (roomId === activeRoomIdRef.current) {
              setMembers(nextMembers as RoomMember[]);
            }
            setRooms((prev) =>
              prev.map((r) => (r.id === roomId ? { ...r, memberCount: nextMembers.length } : r)),
            );
          }
          return;
        }

        if (type === 'room:read') {
          const roomId = Number(data['roomId']);
          const readerId = Number(data['userId']);
          const lastReadAt = typeof data['lastReadAt'] === 'string' ? data['lastReadAt'] : '';
          if (roomId === activeRoomIdRef.current && lastReadAt) {
            setMembers((prev) =>
              prev.map((m) => (m.id === readerId ? { ...m, lastReadAt } : m)),
            );
          }
          return;
        }

        if (type === 'typing:update') {
          const roomId = Number(data['roomId']);
          const users = Array.isArray(data['typingUsers'])
            ? (data['typingUsers'] as TypingUser[]).filter(
                (u) => u && typeof u.id === 'number' && u.id !== userIdRef.current,
              )
            : [];
          if (Number.isInteger(roomId)) {
            setTypingByRoom((prev) => ({ ...prev, [roomId]: users }));
          }
          return;
        }

        if (type === 'message:new') {
          const roomId = Number(data['roomId']);
          const incoming = data['message'] as ChatMessage | undefined;
          if (!incoming || !Number.isInteger(roomId)) return;

          if (roomId === activeRoomIdRef.current) {
            setMessages((prev) => reconcileIncomingMessage(prev, incoming));
            scrollToBottom(true);

            if (incoming.sender.id !== userIdRef.current) {
              const room = roomsRef.current.find((r) => r.id === roomId);
              if (!room?.isMuted && !iosPrefsRef.current.doNotDisturb) {
                playIncomingSound(soundPrefsRef.current, document.hidden);
              }
              if (soundPrefsRef.current.browserNotifications && !room?.isMuted && !iosPrefsRef.current.doNotDisturb) {
                showBrowserNotification({
                  title: `${incoming.sender.displayName} · ${room?.name || 'Obrol'}`,
                  body: iosPrefsRef.current.notificationPreview
                    ? incoming.body ||
                      (incoming.attachment ? `Mengirim ${incoming.attachment.name}` : 'Pesan baru')
                    : 'Pesan baru diterima',
                  tag: `obrol-room-${roomId}`,
                  onClick: () => {
                    setActiveTab('chats');
                    setActiveRoomId(roomId);
                  },
                });
              }
              if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: 'room:read', roomId }));
              }
            }
          }
          return;
        }

        if (type === 'message:edited') {
          const roomId = Number(data['roomId']);
          const messageId = Number(data['messageId']);
          const body = typeof data['body'] === 'string' ? data['body'] : '';
          const editedAt = typeof data['editedAt'] === 'string' ? data['editedAt'] : null;
          if (roomId === activeRoomIdRef.current) {
            setMessages((prev) =>
              prev.map((m) => (m.id === messageId ? { ...m, body, editedAt } : m)),
            );
            setPinnedMessages((prev) =>
              prev.map((m) => (m.id === messageId ? { ...m, body, editedAt } : m)),
            );
          }
          return;
        }

        if (type === 'message:reactions') {
          const roomId = Number(data['roomId']);
          const messageId = Number(data['messageId']);
          const reactions = Array.isArray(data['reactions'])
            ? (data['reactions'] as ReactionSummary[])
            : [];
          if (roomId === activeRoomIdRef.current) {
            setMessages((prev) =>
              prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)),
            );
          }
          return;
        }

        if (type === 'message:pinned') {
          const roomId = Number(data['roomId']);
          const messageId = Number(data['messageId']);
          const isPinned = Boolean(data['isPinned']);
          const msgObj = data['message'] as ChatMessage | undefined;
          if (roomId === activeRoomIdRef.current) {
            setMessages((prev) =>
              prev.map((m) => (m.id === messageId ? { ...m, isPinned } : m)),
            );
            setPinnedMessages((prev) => {
              const without = prev.filter((p) => p.id !== messageId);
              if (isPinned && msgObj) return [msgObj, ...without];
              return without;
            });
          }
          return;
        }

        if (type === 'message:view_once_opened') {
          const roomId = Number(data['roomId']);
          const messageId = Number(data['messageId']);
          const openedAt = typeof data['openedAt'] === 'string' ? data['openedAt'] : new Date().toISOString();
          if (roomId === activeRoomIdRef.current) {
            setMessages((prev) =>
              prev.map((m) => (m.id === messageId ? { ...m, viewOnceOpenedAt: openedAt } : m)),
            );
          }
          return;
        }

        if (type === 'poll:updated') {
          const roomId = Number(data['roomId']);
          const poll = data['poll'] as PollDTO | undefined;
          if (roomId === activeRoomIdRef.current && poll) {
            setMessages((prev) =>
              prev.map((m) => {
                if (!m.poll || m.poll.id !== poll.id) return m;
                // Recompute votedByMe for current user
                const opts = poll.options.map((o) => {
                  const prevOpt = m.poll?.options.find((po) => po.id === o.id);
                  return {
                    ...o,
                    votedByMe:
                      o.voterIds?.includes(userIdRef.current) ??
                      Boolean(prevOpt?.votedByMe),
                  };
                });
                return { ...m, poll: { ...poll, options: opts } };
              }),
            );
          }
          return;
        }

        if (type === 'event:updated') {
          const roomId = Number(data['roomId']);
          const ev = data['event'] as GroupEventDTO | undefined;
          if (roomId === activeRoomIdRef.current && ev) {
            setMessages((prev) =>
              prev.map((m) => {
                if (!m.event || m.event.id !== ev.id) return m;
                const myRsvp = ev.rsvps.find((r) => r.userId === userIdRef.current);
                return { ...m, event: { ...ev, myStatus: myRsvp?.status ?? null } };
              }),
            );
          }
          return;
        }

        if (type === 'room:preview') {
          const roomId = Number(data['roomId']);
          const lastMessage = data['lastMessage'] as RoomSummary['lastMessage'];
          if (!Number.isInteger(roomId) || !lastMessage) return;

          const isCurrentRoom = roomId === activeRoomIdRef.current;
          const isFromOther = lastMessage.senderId !== userIdRef.current;

          setRooms((prev) => {
            const exists = prev.some((r) => r.id === roomId);
            if (!exists) return prev;
            const updated = prev.map((r) => {
              if (r.id !== roomId) return r;
              return {
                ...r,
                lastMessage,
                updatedAt: lastMessage.createdAt,
                unreadCount: isCurrentRoom || !isFromOther ? 0 : r.unreadCount + 1,
              };
            });
            return updated.sort(
              (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
            );
          });

          if (!isCurrentRoom && isFromOther) {
            const room = roomsRef.current.find((r) => r.id === roomId);
            if (!room?.isMuted && !iosPrefsRef.current.doNotDisturb) {
              playIncomingSound(soundPrefsRef.current, true);
              if (soundPrefsRef.current.browserNotifications) {
                showBrowserNotification({
                  title: `${lastMessage.senderName} · ${room?.name || 'Obrol'}`,
                  body: iosPrefsRef.current.notificationPreview ? lastMessage.body : 'Pesan baru diterima',
                  tag: `obrol-room-${roomId}`,
                  onClick: () => {
                    setActiveTab('chats');
                    setActiveRoomId(roomId);
                    setMobileShowChat(true);
                  },
                });
              }
            }
          }
          return;
        }

        if (type === 'room:created') {
          const newRoom = data['room'] as RoomSummary | undefined;
          if (!newRoom) return;
          setRooms((prev) => {
            if (prev.some((r) => r.id === newRoom.id)) return prev;
            return [newRoom, ...prev];
          });
          return;
        }

        if (type === 'room:updated') {
          const patch = data['room'] as (Partial<RoomSummary> & { id: number }) | undefined;
          if (!patch?.id) return;
          setRooms((prev) =>
            prev.map((r) => (r.id === patch.id ? { ...r, ...patch } : r)),
          );
          return;
        }

        if (type === 'room:deleted') {
          const roomId = Number(data['roomId']);
          setRooms((prev) => {
            const next = prev.filter((r) => r.id !== roomId);
            if (activeRoomIdRef.current === roomId) {
              setActiveRoomId(next[0]?.id ?? null);
              setMessages([]);
              setInfoOpen(false);
            }
            return next;
          });
          return;
        }

        if (type === 'message:deleted') {
          const roomId = Number(data['roomId']);
          const messageId = Number(data['messageId']);
          if (roomId === activeRoomIdRef.current) {
            setMessages((prev) => prev.filter((m) => m.id !== messageId));
            setPinnedMessages((prev) => prev.filter((p) => p.id !== messageId));
          }
          return;
        }

        // ---------- WebRTC 1-on-1 Call Signaling ----------
        if (type === 'call:invite') {
          const fromUserId = Number(data['fromUserId']);
          const callType = data['callType'] === 'video' ? 'video' : 'voice';
          const callId = data['callId'] ? Number(data['callId']) : null;
          const fromName = typeof data['fromName'] === 'string' ? data['fromName'] : 'Kontak Obrol';
          const fromAvatar = typeof data['fromAvatar'] === 'string' ? data['fromAvatar'] : null;
          if (activeCallRef.current) {
            socket.send(JSON.stringify({ type: 'call:decline', targetUserId: fromUserId, callId }));
            return;
          }
          setActiveCall({
            callId,
            partnerId: fromUserId,
            partnerName: fromName,
            partnerAvatar: fromAvatar,
            callType,
            direction: 'incoming',
            status: 'ringing',
          });
          return;
        }

        if (type === 'call:accept') {
          const current = activeCallRef.current;
          if (!current) return;
          setActiveCall((prev) => (prev ? { ...prev, status: 'connecting' } : null));
          void (async () => {
            const pc = pcRef.current ?? createPeerConnection(current.partnerId, current.callId);
            if (localStreamRef.current && pc.getSenders().length === 0) {
              localStreamRef.current.getTracks().forEach((t) => pc.addTrack(t, localStreamRef.current!));
            }
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({
                  type: 'call:offer',
                  targetUserId: current.partnerId,
                  callId: current.callId,
                  sdp: offer,
                }),
              );
            }
          })();
          return;
        }

        if (type === 'call:offer') {
          const sdp = data['sdp'] as RTCSessionDescriptionInit | undefined;
          const fromUserId = Number(data['fromUserId']);
          const callId = data['callId'] ? Number(data['callId']) : null;
          if (!sdp) return;
          const pc = pcRef.current;
          if (!pc) {
            pendingOfferRef.current = sdp;
            return;
          }
          void (async () => {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            for (const cand of pendingIceRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
            }
            pendingIceRef.current = [];
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({
                  type: 'call:answer',
                  targetUserId: fromUserId,
                  callId,
                  sdp: answer,
                }),
              );
            }
          })();
          return;
        }

        if (type === 'call:answer') {
          const sdp = data['sdp'] as RTCSessionDescriptionInit | undefined;
          const pc = pcRef.current;
          if (sdp && pc) {
            void (async () => {
              await pc.setRemoteDescription(new RTCSessionDescription(sdp));
              for (const cand of pendingIceRef.current) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
              }
              pendingIceRef.current = [];
              setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
            })();
          }
          return;
        }

        if (type === 'call:ice') {
          const candidate = data['candidate'] as RTCIceCandidateInit | undefined;
          if (!candidate) return;
          const pc = pcRef.current;
          if (pc && pc.remoteDescription) {
            void pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
          } else {
            pendingIceRef.current.push(candidate);
          }
          return;
        }

        if (type === 'call:decline' || type === 'call:end') {
          cleanupCallMedia();
          setActiveCall(null);
          showToast(type === 'call:decline' ? 'Panggilan ditolak.' : 'Panggilan berakhir.');
          return;
        }

        if (type === 'message:error') {
          const clientTempId =
            typeof data['clientTempId'] === 'string' ? data['clientTempId'] : null;
          const msg =
            typeof data['message'] === 'string' ? data['message'] : 'Gagal mengirim pesan.';
          setErrorBanner(msg);
          if (clientTempId) {
            setMessages((prev) =>
              prev.map((m) =>
                m.clientTempId === clientTempId ? { ...m, pending: false, failed: true } : m,
              ),
            );
          }
        }
      };

      socket.onclose = () => {
        if (unmountedRef.current) return;
        setWsState('reconnecting');
        const attempt = reconnectAttemptRef.current + 1;
        reconnectAttemptRef.current = attempt;
        const delay = Math.min(1000 * 1.6 ** attempt, 10_000) + Math.random() * 400;
        reconnectTimerRef.current = window.setTimeout(() => {
          void connect();
        }, delay);
      };

      socket.onerror = () => {
        if (!unmountedRef.current) setWsState('offline');
      };
    };

    void connect();

    return () => {
      unmountedRef.current = true;
      cleanupCallMedia();
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [scrollToBottom, cleanupCallMedia, createPeerConnection, showToast]);

  // ---------- Outgoing & Incoming Call Handlers ----------
  const handleStartCall = async (partner: DirectoryUser, callType: 'voice' | 'video') => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setErrorBanner('Koneksi real-time belum siap untuk panggilan.');
      return;
    }
    let callId: number | null = null;
    try {
      const res = await authFetch('/api/calls', {
        method: 'POST',
        body: JSON.stringify({ calleeId: partner.id, callType, roomId: activeRoomId }),
      });
      if (res.ok) {
        const data = (await res.json()) as { call?: { id: number } };
        callId = data.call?.id ?? null;
      }
    } catch {
      // continue signaling even if log fails
    }

    setActiveCall({
      callId,
      partnerId: partner.id,
      partnerName: partner.displayName,
      partnerAvatar: partner.avatarUrl,
      callType,
      direction: 'outgoing',
      status: 'ringing',
    });

    const stream = await acquireLocalMedia(callType);
    const pc = createPeerConnection(partner.id, callId);
    if (stream) stream.getTracks().forEach((t) => pc.addTrack(t, stream));

    ws.send(
      JSON.stringify({
        type: 'call:invite',
        targetUserId: partner.id,
        callId,
        callType,
        fromName: user.displayName,
        fromAvatar: user.avatarUrl,
      }),
    );
  };

  const handleAcceptCall = async () => {
    if (!activeCall) return;
    setActiveCall((prev) => (prev ? { ...prev, status: 'connecting' } : null));
    const stream = await acquireLocalMedia(activeCall.callType);
    const pc = createPeerConnection(activeCall.partnerId, activeCall.callId);
    if (stream) stream.getTracks().forEach((t) => pc.addTrack(t, stream));

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'call:accept',
          targetUserId: activeCall.partnerId,
          callId: activeCall.callId,
        }),
      );
    }

    if (pendingOfferRef.current) {
      const sdp = pendingOfferRef.current;
      pendingOfferRef.current = null;
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      for (const cand of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
      }
      pendingIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      wsRef.current?.send(
        JSON.stringify({
          type: 'call:answer',
          targetUserId: activeCall.partnerId,
          callId: activeCall.callId,
          sdp: answer,
        }),
      );
    }
  };

  const handleDeclineCall = () => {
    if (!activeCall) return;
    if (activeCall.callId) {
      void authFetch(`/api/calls/${activeCall.callId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'declined', durationSeconds: 0 }),
      });
    }
    wsRef.current?.send(
      JSON.stringify({
        type: 'call:decline',
        targetUserId: activeCall.partnerId,
        callId: activeCall.callId,
      }),
    );
    cleanupCallMedia();
    setActiveCall(null);
  };

  const handleHangupCall = (durationSeconds: number) => {
    if (!activeCall) return;
    if (activeCall.callId) {
      void authFetch(`/api/calls/${activeCall.callId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: durationSeconds > 0 ? 'ended' : 'missed', durationSeconds }),
      });
    }
    wsRef.current?.send(
      JSON.stringify({
        type: 'call:end',
        targetUserId: activeCall.partnerId,
        callId: activeCall.callId,
      }),
    );
    cleanupCallMedia();
    setActiveCall(null);
  };

  const handleToggleCallAudio = (muted: boolean) => {
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !muted;
    });
  };

  const handleToggleCallVideo = (off: boolean) => {
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !off;
    });
  };

  const handleShareScreen = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia || !pcRef.current) {
      setCallNotice('Berbagi layar tidak didukung di browser ini.');
      return;
    }
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = screen.getVideoTracks()[0];
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && track) {
        await sender.replaceTrack(track);
        track.onended = () => {
          const cam = localStreamRef.current?.getVideoTracks()[0];
          if (cam) void sender.replaceTrack(cam);
        };
      }
    } catch {
      setCallNotice('Berbagi layar dibatalkan.');
    }
  };

  // ---------- Room & Message Actions ----------
  const openRoomDirect = (roomId: number) => {
    setActiveTab('chats');
    setActiveRoomId(roomId);
    setMobileShowChat(true);
    setRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, unreadCount: 0 } : r)));
  };

  const handleSelectRoom = (room: RoomSummary) => {
    if (room.isLocked && !unlockedRoomIds.includes(room.id)) {
      setLockedRoomPrompt(room);
      return;
    }
    openRoomDirect(room.id);
  };

  const handleOpenSelfChat = async () => {
    try {
      const res = await authFetch('/api/rooms/self', { method: 'POST' });
      const data = (await res.json()) as { room?: RoomSummary; error?: string };
      if (!res.ok || !data.room) {
        setErrorBanner(data.error || 'Gagal membuka Catatan Saya.');
        return;
      }
      setRooms((prev) => (prev.some((r) => r.id === data.room!.id) ? prev : [data.room!, ...prev]));
      openRoomDirect(data.room.id);
    } catch {
      setErrorBanner('Gagal membuka Catatan Saya.');
    }
  };

  const handleSendMessage = async (
    body: string,
    attachmentFile?: File | null,
    opts?: { isViewOnce?: boolean; messageType?: string },
  ) => {
    if (!activeRoomId) return;
    const replySnapshot = replyTo;
    setReplyTo(null);

    if (attachmentFile) {
      setUploading(true);
      setErrorBanner(null);
      try {
        const base64Data = await fileToBase64(attachmentFile);
        const clientTempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const res = await authFetch(`/api/rooms/${activeRoomId}/upload`, {
          method: 'POST',
          body: JSON.stringify({
            body,
            replyToId: replySnapshot?.id ?? null,
            fileName: attachmentFile.name,
            mimeType: attachmentFile.type,
            base64Data,
            clientTempId,
            isViewOnce: Boolean(opts?.isViewOnce),
            messageType: opts?.messageType || 'text',
          }),
        });
        const data = (await res.json()) as { message?: ChatMessage; error?: string };
        if (!res.ok || !data.message) {
          setErrorBanner(data.error || 'Gagal mengunggah lampiran.');
          return;
        }
        playSentSound(soundPrefsRef.current);
        setMessages((prev) => reconcileIncomingMessage(prev, data.message!));
        scrollToBottom(true);
      } catch {
        setErrorBanner('Gagal mengunggah lampiran.');
      } finally {
        setUploading(false);
      }
      return;
    }

    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setErrorBanner('Koneksi real-time sedang menyambung ulang. Coba kirim sebentar lagi.');
      return;
    }

    const clientTempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimisticMsg: ChatMessage = {
      id: -Date.now(),
      roomId: activeRoomId,
      body,
      clientTempId,
      createdAt: new Date().toISOString(),
      replyTo: replySnapshot
        ? {
            id: replySnapshot.id,
            body: replySnapshot.body,
            senderName: replySnapshot.sender.displayName,
            hasAttachment: Boolean(replySnapshot.attachment),
          }
        : null,
      reactions: [],
      sender: {
        id: user.id,
        uid: user.uid,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        authProvider: user.authProvider,
      },
      pending: true,
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    scrollToBottom(true);
    playSentSound(soundPrefsRef.current);

    ws.send(
      JSON.stringify({
        type: 'message:send',
        roomId: activeRoomId,
        clientTempId,
        replyToId: replySnapshot?.id ?? null,
        body,
      }),
    );
  };

  const handleSaveEdit = (messageId: number) => {
    const clean = editingText.trim();
    if (!activeRoomId || !clean) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'message:edit',
          roomId: activeRoomId,
          messageId,
          body: clean,
        }),
      );
    }
    setEditingMsgId(null);
    setEditingText('');
  };

  const reactionBurstTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (reactionBurstTimerRef.current) {
        window.clearTimeout(reactionBurstTimerRef.current);
      }
    };
  }, []);

  const handleToggleReaction = (messageId: number, emoji: string) => {
    if (!activeRoomId || messageId <= 0) return;
    const targetMsg = messages.find((m) => m.id === messageId);
    const alreadyReacted = (targetMsg?.reactions ?? []).some(
      (r) => r.emoji === emoji && r.userIds.includes(user.id),
    );

    // Instant optimistic UI update for snappy feedback
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, reactions: toggleReactionSummary(m.reactions, emoji, user.id) }
          : m,
      ),
    );

    // Smooth burst animation when adding a reaction
    if (!alreadyReacted) {
      triggerHaptic(iosPrefs.hapticsEnabled, 12);
      setReactionBurst({ msgId: messageId, emoji, key: Date.now() });
      if (reactionBurstTimerRef.current) {
        window.clearTimeout(reactionBurstTimerRef.current);
      }
      reactionBurstTimerRef.current = window.setTimeout(() => {
        setReactionBurst(null);
      }, 820);
    }

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'message:react',
          roomId: activeRoomId,
          messageId,
          emoji,
        }),
      );
    }
    setReactionPickerMsgId(null);
  };

  const handleTogglePin = (messageId: number, pinned: boolean) => {
    if (!activeRoomId || messageId <= 0) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'message:pin',
          roomId: activeRoomId,
          messageId,
          pinned,
        }),
      );
    }
  };

  const handleToggleStar = async (messageId: number) => {
    try {
      const res = await authFetch(`/api/messages/${messageId}/star`, { method: 'POST' });
      const data = (await res.json()) as { isStarred?: boolean };
      if (res.ok && typeof data.isStarred === 'boolean') {
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, isStarred: data.isStarred } : m)),
        );
        showToast(data.isStarred ? 'Pesan dibintangi.' : 'Bintang dihapus.');
      }
    } catch {
      setErrorBanner('Gagal mengubah bintang pesan.');
    }
  };

  const handleHideForMe = async (messageId: number) => {
    try {
      const res = await authFetch(`/api/messages/${messageId}/hide`, { method: 'POST' });
      if (res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
        showToast('Pesan dihapus untuk Anda.');
      }
    } catch {
      setErrorBanner('Gagal menghapus pesan.');
    }
  };

  const handleForwardMessage = async (targetRoomId: number) => {
    if (!forwardMsgId) return;
    try {
      const res = await authFetch(`/api/messages/${forwardMsgId}/forward`, {
        method: 'POST',
        body: JSON.stringify({ targetRoomId }),
      });
      if (res.ok) {
        showToast('Pesan diteruskan.');
      } else {
        const data = (await res.json()) as { error?: string };
        setErrorBanner(data.error || 'Gagal meneruskan pesan.');
      }
    } catch {
      setErrorBanner('Gagal meneruskan pesan.');
    }
  };

  const handleOpenViewOnce = async (messageId: number) => {
    try {
      const res = await authFetch(`/api/messages/${messageId}/open-once`, { method: 'POST' });
      const data = (await res.json()) as {
        body?: string;
        attachmentName?: string | null;
        attachmentMime?: string | null;
        attachmentData?: string | null;
        error?: string;
      };
      if (!res.ok) {
        setErrorBanner(data.error || 'Pesan sekali lihat tidak tersedia.');
        return;
      }
      setViewOncePayload(data);
    } catch {
      setErrorBanner('Gagal membuka pesan sekali lihat.');
    }
  };

  const handleCreatePoll = async (payload: {
    question: string;
    options: string[];
    allowMultiple: boolean;
  }) => {
    if (!activeRoomId) return;
    const res = await authFetch(`/api/rooms/${activeRoomId}/polls`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setErrorBanner(data.error || 'Gagal membuat polling.');
    }
  };

  const handleVotePoll = async (pollId: number, optionId: number) => {
    try {
      const res = await authFetch(`/api/polls/${pollId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      });
      if (res.ok) {
        const data = (await res.json()) as { poll?: PollDTO };
        if (data.poll) {
          setMessages((prev) =>
            prev.map((m) => (m.poll && m.poll.id === data.poll!.id ? { ...m, poll: data.poll } : m)),
          );
        }
      }
    } catch {
      setErrorBanner('Gagal mengirim suara polling.');
    }
  };

  const handleCreateEvent = async (payload: {
    title: string;
    description: string;
    location: string;
    eventAt: string;
  }) => {
    if (!activeRoomId) return;
    const res = await authFetch(`/api/rooms/${activeRoomId}/events`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      setErrorBanner(data.error || 'Gagal membuat acara grup.');
    }
  };

  const handleRsvpEvent = async (eventId: number, status: 'going' | 'maybe' | 'declined') => {
    try {
      const res = await authFetch(`/api/events/${eventId}/rsvp`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        const data = (await res.json()) as { event?: GroupEventDTO };
        if (data.event) {
          setMessages((prev) =>
            prev.map((m) =>
              m.event && m.event.id === data.event!.id ? { ...m, event: data.event } : m,
            ),
          );
        }
      }
    } catch {
      setErrorBanner('Gagal menyimpan RSVP.');
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    const content = msg.body || (msg.attachment ? msg.attachment.name : '');
    if (!content) return;
    await navigator.clipboard.writeText(content).catch(() => undefined);
    setCopiedMsgId(msg.id);
    window.setTimeout(() => setCopiedMsgId((cur) => (cur === msg.id ? null : cur)), 1500);
  };

  const handleUpdateRoomPrefs = async (
    patch: Partial<{
      isPinned: boolean;
      isMuted: boolean;
      isArchived: boolean;
      isFavorite: boolean;
      isLocked: boolean;
    }>,
  ) => {
    if (!activeRoomId) return;
    const res = await authFetch(`/api/rooms/${activeRoomId}/prefs`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { prefs?: Partial<RoomSummary>; error?: string };
    if (!res.ok) {
      setErrorBanner(data.error || 'Gagal menyimpan preferensi obrolan.');
      return;
    }
    setRooms((prev) =>
      prev.map((r) => (r.id === activeRoomId ? { ...r, ...patch } : r)),
    );
    showToast('Preferensi obrolan diperbarui.');
  };

  const handleUpdateRoomSettings = async (
    patch: Partial<{ adminOnly: boolean; disappearingSeconds: number | null }>,
  ) => {
    if (!activeRoomId) return;
    const res = await authFetch(`/api/rooms/${activeRoomId}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setErrorBanner(data.error || 'Gagal memperbarui pengaturan grup.');
      return;
    }
    setRooms((prev) =>
      prev.map((r) => (r.id === activeRoomId ? { ...r, ...patch } : r)),
    );
    showToast('Pengaturan grup diperbarui.');
  };

  const handleTypingChange = useCallback((isTyping: boolean) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !activeRoomIdRef.current) return;
    ws.send(
      JSON.stringify({
        type: isTyping ? 'typing:start' : 'typing:stop',
        roomId: activeRoomIdRef.current,
      }),
    );
  }, []);

  const handleDeleteMessage = async (messageId: number) => {
    if (!activeRoomId || messageId <= 0) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'message:delete', roomId: activeRoomId, messageId }));
      return;
    }
    try {
      await authFetch(`/api/rooms/${activeRoomId}/messages/${messageId}`, { method: 'DELETE' });
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch {
      setErrorBanner('Gagal menghapus pesan.');
    }
  };

  const handleStartDmWithUser = async (targetUserId: number) => {
    try {
      const res = await authFetch('/api/rooms/dm', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      const data = (await res.json()) as { room?: RoomSummary; error?: string };
      if (!res.ok || !data.room) {
        setErrorBanner(data.error || 'Gagal membuka obrolan pribadi.');
        return;
      }
      setRooms((prev) => {
        if (prev.some((r) => r.id === data.room!.id)) return prev;
        return [data.room!, ...prev];
      });
      openRoomDirect(data.room.id);
      setInfoOpen(false);
    } catch {
      setErrorBanner('Gagal membuka obrolan pribadi.');
    }
  };

  const handleRoomCreated = (room: RoomSummary) => {
    setRooms((prev) => (prev.some((r) => r.id === room.id) ? prev : [room, ...prev]));
    openRoomDirect(room.id);
  };

  const handleRoomUpdated = (patch: Partial<RoomSummary> & { id: number }) => {
    setRooms((prev) => prev.map((r) => (r.id === patch.id ? { ...r, ...patch } : r)));
  };

  const handleRoomDeleted = (roomId: number) => {
    setRooms((prev) => {
      const next = prev.filter((r) => r.id !== roomId);
      if (activeRoomId === roomId) {
        setActiveRoomId(next[0]?.id ?? null);
        setMessages([]);
        setInfoOpen(false);
      }
      return next;
    });
  };

  const handleRoomJoined = async (roomId: number) => {
    await fetchRooms(false);
    openRoomDirect(roomId);
  };

  const handleUserProfileUpdated = (updated: UserProfile) => {
    onUserUpdated(updated);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'profile:updated', displayName: updated.displayName }));
    }
    setMembers((prev) =>
      prev.map((m) => (m.id === updated.id ? { ...m, displayName: updated.displayName } : m)),
    );
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
    setPressingMsgId(null);
  };

  const handleMsgPointerDown = (e: React.PointerEvent<HTMLElement>, msg: ChatMessage) => {
    if (msg.id <= 0 || msg.pending || editingMsgId === msg.id || selectMode) return;
    if (e.button === 2) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea, audio, video')) return;

    longPressFiredRef.current = false;
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    setPressingMsgId(msg.id);
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      setPressingMsgId(null);
      triggerHaptic(iosPrefsRef.current.hapticsEnabled, 14);
      setContextMenuMsg(msg);
    }, 420);
  };

  const handleMsgPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!longPressStartRef.current) return;
    const dx = Math.abs(e.clientX - longPressStartRef.current.x);
    const dy = Math.abs(e.clientY - longPressStartRef.current.y);
    if (dx > 10 || dy > 10) cancelLongPress();
  };

  const toggleSelectMsg = (msgId: number) => {
    if (msgId <= 0) return;
    setSelectedMsgIds((prev) =>
      prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId],
    );
  };

  const handleBulkCopy = async () => {
    const chosen = messages.filter((m) => selectedMsgIds.includes(m.id));
    const text = chosen
      .map((m) => `[${m.sender.displayName}] ${m.body || m.attachment?.name || ''}`.trim())
      .filter(Boolean)
      .join('\n');
    if (text) {
      await navigator.clipboard.writeText(text).catch(() => undefined);
      showToast(`${chosen.length} pesan disalin.`);
    }
    setSelectMode(false);
    setSelectedMsgIds([]);
  };

  const handleBulkStar = async () => {
    const ids = [...selectedMsgIds];
    for (const id of ids) {
      await authFetch(`/api/messages/${id}/star`, { method: 'POST' }).catch(() => undefined);
    }
    setMessages((prev) =>
      prev.map((m) => (ids.includes(m.id) ? { ...m, isStarred: true } : m)),
    );
    showToast(`${ids.length} pesan dibintangi.`);
    setSelectMode(false);
    setSelectedMsgIds([]);
  };

  const handleBulkDelete = async (forEveryone: boolean) => {
    const ids = [...selectedMsgIds];
    for (const id of ids) {
      const target = messages.find((m) => m.id === id);
      if (!target) continue;
      const canDelAll =
        target.sender.id === user.id ||
        activeRoom?.createdById === user.id ||
        activeRoom?.myRole === 'admin' ||
        activeRoom?.myRole === 'owner';
      if (forEveryone && canDelAll) {
        await handleDeleteMessage(id);
      } else {
        await handleHideForMe(id);
      }
    }
    showToast(forEveryone ? `${ids.length} pesan dihapus.` : `${ids.length} pesan disembunyikan.`);
    setSelectMode(false);
    setSelectedMsgIds([]);
  };

  const handleForwardMultiple = async (targetRoomId: number, ids: number[]) => {
    for (const id of ids) {
      await authFetch(`/api/messages/${id}/forward`, {
        method: 'POST',
        body: JSON.stringify({ targetRoomId }),
      }).catch(() => undefined);
    }
    showToast(`${ids.length} pesan diteruskan.`);
    setBulkForwardIds(null);
    setSelectMode(false);
    setSelectedMsgIds([]);
  };

  const canUserDeleteForEveryone = (msg: ChatMessage) =>
    msg.sender.id === user.id ||
    activeRoom?.createdById === user.id ||
    activeRoom?.myRole === 'owner' ||
    activeRoom?.myRole === 'admin';

  const onlineSet = new Set(onlineUserIds);
  const onlineInRoomCount = members.filter((m) => onlineSet.has(m.id)).length;
  const wallpaperCls = getIosWallpaperClasses(iosPrefs.wallpaper || userSettings?.wallpaper);
  const fontSizeCls = getIosFontClass(iosPrefs.fontScale || userSettings?.fontSize);
  const showMobileBottomNav = !(activeTab === 'chats' && mobileShowChat) && !selectMode;
  const isDarkEffective = resolveEffectiveTheme(theme) === 'dark';

  const navItems: Array<{ key: NavTab; label: string; icon: typeof MessageSquareText; badge?: number }> = [
    { key: 'chats', label: t('nav.chats'), icon: MessageSquareText, badge: totalUnreadCount },
    { key: 'updates', label: t('nav.updates'), icon: CircleDashed },
    { key: 'location', label: t('nav.location'), icon: MapPin },
    { key: 'communities', label: t('nav.communities'), icon: Users },
    { key: 'calls', label: t('nav.calls'), icon: Phone },
    { key: 'settings', label: t('nav.settings'), icon: Settings },
  ];

  void getWallpaperClasses;
  void getFontSizeClass;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#F2F2F7] dark:bg-black">
      {/* Desktop slim iOS frosted navigation rail */}
      <nav
        aria-label={t('nav.mainAria')}
        className="hidden lg:flex w-[72px] shrink-0 flex-col items-center justify-between border-r border-black/[0.08] dark:border-white/[0.1] ios-glass py-3.5"
      >
        <div className="flex flex-col items-center gap-2">
          <div className="mb-2 inline-flex h-11 w-11 items-center justify-center rounded-[14px] ios-accent-bg text-white shadow-sm">
            <MessageSquare className="h-5.5 w-5.5" aria-hidden="true" />
          </div>
          {navItems.map((item) => {
            const active = activeTab === item.key;
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                title={item.label}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                className={`relative inline-flex h-11 w-11 items-center justify-center rounded-[13px] transition-all cursor-pointer active:scale-95 ${
                  active
                    ? 'ios-accent-soft ios-accent-text'
                    : 'text-[#8E8E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-black dark:hover:text-white'
                }`}
              >
                <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
                {Boolean(item.badge && item.badge > 0) && (
                  <span className="absolute -top-0.5 -right-0.5 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full ios-accent-bg px-1 text-[9.5px] font-mono font-bold text-white shadow-xs">
                    {item.badge! > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setAiModalOpen(true)}
            title="Asisten AI Obrol"
            aria-label="Buka Asisten AI"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full ios-accent-text hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setGlobalSearchOpen(true)}
            title="Pencarian Global"
            aria-label="Pencarian Global"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#8E8E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-black dark:hover:text-white cursor-pointer"
          >
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            title={isDarkEffective ? 'Mode Terang' : 'Mode Gelap'}
            aria-label="Ubah tema"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#8E8E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-black dark:hover:text-white cursor-pointer"
          >
            {isDarkEffective ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
          </button>
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            title={user.displayName}
            aria-label="Edit profil"
            className="rounded-full ring-2 ring-transparent hover:ring-black/15 dark:hover:ring-white/25 transition-all cursor-pointer"
          >
            <Avatar name={user.displayName} avatarUrl={user.avatarUrl} seed={user.uid} size="sm" />
          </button>
          <button
            type="button"
            onClick={onLogout}
            title="Keluar"
            aria-label="Keluar akun"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#8E8E93] hover:bg-[#FF3B30]/10 hover:text-[#FF3B30] cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </nav>

      {/* Main Content Area by Active Tab */}
      <div className={`flex flex-1 min-w-0 h-full ${showMobileBottomNav ? 'pb-16 lg:pb-0' : ''}`}>
        {activeTab === 'chats' && (
          <>
            {/* Sidebar */}
            <div className={`${mobileShowChat ? 'hidden lg:flex' : 'flex'} h-full w-full lg:w-auto shrink-0`}>
              <RoomSidebar
                user={user}
                rooms={rooms}
                activeRoomId={activeRoomId}
                searchQuery={searchQuery}
                filter={chatFilter}
                typingByRoom={typingByRoom}
                onlineUserIds={onlineUserIds}
                loadingRooms={loadingRooms}
                theme={theme}
                onToggleTheme={onToggleTheme}
                onSearchChange={setSearchQuery}
                onFilterChange={setChatFilter}
                onSelectRoom={handleSelectRoom}
                onOpenCreateRoom={() => setCreateModalOpen(true)}
                onOpenJoinRoom={() => setJoinModalOpen(true)}
                onOpenNewDm={() => setNewDmModalOpen(true)}
                onOpenSelfChat={() => void handleOpenSelfChat()}
                onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
              />
            </div>

            {/* Main chat pane */}
            <main className={`${mobileShowChat ? 'flex' : 'hidden lg:flex'} h-full min-w-0 flex-1 flex-col bg-white dark:bg-black`}>
              {activeRoom ? (
                <>
                  {/* Top iOS frosted header */}
                  <header className="ios-glass flex h-16 items-center justify-between gap-2 sm:gap-3 border-b border-black/[0.08] dark:border-white/[0.1] px-3 sm:px-5 shrink-0">
                    {selectMode ? (
                      <div className="flex w-full items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectMode(false);
                            setSelectedMsgIds([]);
                          }}
                          className="text-[15px] font-medium ios-accent-text cursor-pointer"
                        >
                          Batal
                        </button>
                        <span className="text-[15px] font-semibold text-black dark:text-white tabular-nums">
                          {selectedMsgIds.length} Dipilih
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const allIds = messages.filter((m) => m.id > 0).map((m) => m.id);
                            setSelectedMsgIds(selectedMsgIds.length === allIds.length ? [] : allIds);
                          }}
                          className="text-[14px] font-medium ios-accent-text cursor-pointer"
                        >
                          {selectedMsgIds.length === messages.filter((m) => m.id > 0).length ? 'Kosongkan' : 'Semua'}
                        </button>
                      </div>
                    ) : (
                    <>
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setMobileShowChat(false)}
                        aria-label="Kembali ke daftar ruang"
                        className="inline-flex lg:hidden h-9 w-9 shrink-0 items-center justify-center rounded-full ios-accent-text hover:bg-black/[0.05] dark:hover:bg-white/[0.1] cursor-pointer"
                      >
                        <ArrowLeft className="h-5.5 w-5.5" aria-hidden="true" />
                      </button>

                      {activeRoom.isSelfChat ? (
                        <span className="hidden sm:inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ios-accent-bg text-white">
                          <Bookmark className="h-4.5 w-4.5" aria-hidden="true" />
                        </span>
                      ) : activeRoom.isDirect && activeRoom.dmPartner ? (
                        <Avatar
                          name={activeRoom.dmPartner.displayName}
                          avatarUrl={activeRoom.dmPartner.avatarUrl}
                          seed={activeRoom.dmPartner.uid}
                          size="md"
                          online={onlineSet.has(activeRoom.dmPartner.id)}
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="hidden sm:inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                        >
                          {activeRoom.isPrivate ? <Lock className="h-4 w-4" /> : <Hash className="h-4 w-4" />}
                        </span>
                      )}

                      <div className="min-w-0">
                        <h1 className="truncate text-sm sm:text-base font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span className="truncate">{activeRoom.name}</span>
                          {activeRoom.disappearingSeconds && (
                            <span title={`Pesan sementara: ${formatDisappearingLabel(activeRoom.disappearingSeconds)}`} className="shrink-0 text-teal-700 dark:text-teal-400">
                              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                          )}
                        </h1>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {activeRoom.isSelfChat ? (
                            <span>Catatan pribadi Anda</span>
                          ) : activeRoom.isDirect && activeRoom.dmPartner ? (
                            <span className={onlineSet.has(activeRoom.dmPartner.id) ? 'text-emerald-700 dark:text-emerald-400 font-medium' : ''}>
                              {onlineSet.has(activeRoom.dmPartner.id) ? 'Online' : 'Offline'}
                            </span>
                          ) : (
                            <>
                              <span className="tabular-nums">{members.length || activeRoom.memberCount} anggota</span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                                {onlineInRoomCount} online
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                      {activeRoom.isDirect && activeRoom.dmPartner && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void handleStartCall(
                                {
                                  id: activeRoom.dmPartner!.id,
                                  uid: activeRoom.dmPartner!.uid,
                                  displayName: activeRoom.dmPartner!.displayName,
                                  avatarUrl: activeRoom.dmPartner!.avatarUrl,
                                  authProvider: 'phone',
                                },
                                'voice',
                              )
                            }
                            aria-label="Panggilan suara"
                            title="Panggilan suara"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Phone className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleStartCall(
                                {
                                  id: activeRoom.dmPartner!.id,
                                  uid: activeRoom.dmPartner!.uid,
                                  displayName: activeRoom.dmPartner!.displayName,
                                  avatarUrl: activeRoom.dmPartner!.avatarUrl,
                                  authProvider: 'phone',
                                },
                                'video',
                              )
                            }
                            aria-label="Panggilan video"
                            title="Panggilan video"
                            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <Video className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setAudioSettingsOpen(true)}
                            aria-label="Pengaturan audio"
                            title="Pengaturan mikrofon & speaker"
                            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => setAiModalOpen(true)}
                        aria-label="Ringkas atau tanya Asisten AI"
                        title="Asisten AI"
                        className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/60 cursor-pointer"
                      >
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMsgSearchOpen((o) => !o);
                          setMsgSearchQuery('');
                          setMsgSearchDate('');
                          setMsgSearchResults([]);
                        }}
                        aria-label="Cari pesan di ruang ini"
                        aria-expanded={msgSearchOpen}
                        title="Cari pesan"
                        className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                          msgSearchOpen
                            ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <Search className="h-4 w-4" aria-hidden="true" />
                      </button>

                      <div className="relative">
                        <button
                          type="button"
                          data-sound-menu-trigger="true"
                          onClick={() => setSoundMenuOpen((o) => !o)}
                          aria-label="Pengaturan notifikasi suara"
                          aria-expanded={soundMenuOpen}
                          title={soundPrefs.enabled ? 'Suara notifikasi aktif' : 'Suara notifikasi senyap'}
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                            soundMenuOpen
                              ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                          }`}
                        >
                          {soundPrefs.enabled ? (
                            <Volume2 className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <VolumeX className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          )}
                        </button>
                        {soundMenuOpen && (
                          <SoundMenu
                            prefs={soundPrefs}
                            onChange={setSoundPrefs}
                            onClose={() => setSoundMenuOpen(false)}
                          />
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setInfoOpen((o) => !o)}
                        aria-label={infoOpen ? 'Tutup info ruang' : 'Buka info ruang'}
                        aria-expanded={infoOpen}
                        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          infoOpen
                            ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <Info className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden md:inline">Info Ruang</span>
                      </button>
                    </div>
                    </>
                    )}
                  </header>

                  {/* In-room search bar with date picker */}
                  {msgSearchOpen && (
                    <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-sm px-4 py-2.5 shrink-0 animate-slide-down">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative flex-1 min-w-[160px]">
                          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                          <input
                            type="search"
                            autoFocus
                            aria-label="Kata kunci pencarian pesan"
                            placeholder="Cari isi pesan atau nama lampiran..."
                            value={msgSearchQuery}
                            onChange={(e) => setMsgSearchQuery(e.target.value)}
                            className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                          />
                        </div>
                        <input
                          type="date"
                          aria-label="Filter tanggal pesan"
                          value={msgSearchDate}
                          onChange={(e) => setMsgSearchDate(e.target.value)}
                          className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-slate-700 dark:text-slate-200 focus:border-teal-700 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setMsgSearchOpen(false);
                            setMsgSearchQuery('');
                            setMsgSearchDate('');
                            setMsgSearchResults([]);
                          }}
                          aria-label="Tutup pencarian pesan"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>

                      {(msgSearchQuery.trim() || msgSearchDate) && (
                        <div className="mt-2 max-h-48 overflow-y-auto chat-scrollbar space-y-1">
                          {msgSearching ? (
                            <div className="flex items-center gap-2 py-2 text-xs text-slate-500">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              Mencari pesan...
                            </div>
                          ) : msgSearchResults.length === 0 ? (
                            <p className="py-2 text-xs text-slate-500 dark:text-slate-400">
                              Tidak ditemukan pesan yang cocok.
                            </p>
                          ) : (
                            msgSearchResults.map((resMsg) => (
                              <button
                                key={resMsg.id}
                                type="button"
                                onClick={() => {
                                  jumpToMessage(resMsg.id);
                                  setMsgSearchOpen(false);
                                }}
                                className="w-full text-left rounded-lg px-3 py-2 text-xs hover:bg-white dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                                    {resMsg.sender.displayName}
                                  </span>
                                  <span className="font-mono tabular-nums text-[10px] text-slate-400">
                                    {formatMessageTime(resMsg.createdAt)}
                                  </span>
                                </div>
                                <p className="truncate text-slate-600 dark:text-slate-300 mt-0.5">
                                  {resMsg.body || (resMsg.attachment ? `Lampiran: ${resMsg.attachment.name}` : '')}
                                </p>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pinned message banner */}
                  {latestPinned && (
                    <div className="flex items-center justify-between gap-3 border-b border-teal-200/70 dark:border-slate-800 bg-teal-50/75 dark:bg-teal-950/35 px-4 sm:px-5 py-2 text-xs shrink-0 animate-slide-down">
                      <button
                        type="button"
                        onClick={() => jumpToMessage(latestPinned.id)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <Pin className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                        <span className="font-semibold text-teal-900 dark:text-teal-200 shrink-0">
                          Disematkan:
                        </span>
                        <span className="truncate text-teal-800 dark:text-teal-300">
                          {latestPinned.body ||
                            (latestPinned.attachment ? `Lampiran: ${latestPinned.attachment.name}` : '')}
                        </span>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        {pinnedMessages.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setInfoOpen(true)}
                            className="text-[11px] font-medium text-teal-800 dark:text-teal-300 hover:underline cursor-pointer tabular-nums"
                          >
                            +{pinnedMessages.length - 1} lainnya
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleTogglePin(latestPinned.id, false)}
                          aria-label="Lepas sematan pesan"
                          className="rounded p-0.5 text-teal-700 dark:text-teal-400 hover:bg-teal-100 dark:hover:bg-teal-900/60 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}

                  {(wsState === 'reconnecting' || wsState === 'offline') && (
                    <div role="status" className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 px-4 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200 text-center shrink-0">
                      Koneksi terputus — menyambung ulang secara otomatis...
                    </div>
                  )}

                  {errorBanner && (
                    <div role="alert" className="bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900 px-4 py-2 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-2 shrink-0">
                      <span>{errorBanner}</span>
                      <button type="button" onClick={() => setErrorBanner(null)} className="font-medium underline cursor-pointer shrink-0">
                        Tutup
                      </button>
                    </div>
                  )}

                  {/* Message list with personalized wallpaper */}
                  <div
                    role="log"
                    aria-live="polite"
                    aria-label={`Pesan di ${activeRoom.name}`}
                    className={`flex-1 overflow-y-auto chat-scrollbar px-4 py-5 sm:px-6 ${wallpaperCls}`}
                  >
                    {loadingMessages ? (
                      <div className="space-y-4 max-w-2xl" aria-label="Memuat pesan">
                        {[1, 2, 3].map((i) => (
                          <div key={i} className="flex items-start gap-3 animate-pulse">
                            <div className="h-8 w-8 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                            <div className="space-y-2 flex-1">
                              <div className="h-3 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                              <div className="h-10 w-3/5 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center text-center px-6 py-12">
                        <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 mb-3 shadow-xs">
                          <MessageSquareText className="h-6 w-6" aria-hidden="true" />
                        </div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                          {activeRoom.isSelfChat ? 'Ruang Catatan Pribadi Anda' : `Mulai percakapan di ${activeRoom.name}`}
                        </h2>
                        <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                          {activeRoom.description || 'Belum ada pesan di ruang ini. Sapa anggota lain atau kirim catatan pertama Anda.'}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-6">
                        {messageGroups.map((group) => (
                          <div key={group.dateKey} className="space-y-4">
                            <div className="flex items-center gap-3">
                              <span className="h-px flex-1 bg-slate-200/80 dark:bg-slate-800" />
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {group.dateLabel}
                              </span>
                              <span className="h-px flex-1 bg-slate-200/80 dark:bg-slate-800" />
                            </div>

                            {group.clusters.map((cluster) => {
                              const isMine = cluster.senderId === user.id;
                              return (
                                <div
                                  key={`${group.dateKey}-${cluster.messages[0].id}-${cluster.messages[0].clientTempId ?? ''}`}
                                  className={`flex items-start gap-2.5 ${isMine ? 'justify-end' : 'justify-start'}`}
                                >
                                  {!isMine && (
                                    <div className="mt-0.5 shrink-0">
                                      <Avatar
                                        name={cluster.sender.displayName}
                                        avatarUrl={cluster.sender.avatarUrl}
                                        seed={cluster.sender.uid}
                                        size="sm"
                                        online={onlineSet.has(cluster.sender.id)}
                                      />
                                    </div>
                                  )}

                                  <div className={`flex max-w-[85%] sm:max-w-[72%] flex-col gap-1.5 ${isMine ? 'items-end' : 'items-start'}`}>
                                    <div className={`flex items-baseline gap-2 px-1 text-xs ${isMine ? 'flex-row-reverse' : ''}`}>
                                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                                        {isMine ? 'Anda' : cluster.sender.displayName}
                                      </span>
                                      <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                                        {formatMessageTime(cluster.messages[0].createdAt)}
                                      </span>
                                    </div>

                                    {cluster.messages.map((msg, msgIdx) => {
                                      const msgKey = msg.clientTempId || String(msg.id);
                                      const receiptInfo = isMine
                                        ? getReadReceiptInfo(msg, user.id, members)
                                        : null;
                                      const isLatestOutgoing = isMine && msgKey === lastOutgoingMsgKey;
                                      const isEditing = editingMsgId === msg.id;
                                      const isHighlighted = highlightedMsgId === msg.id;
                                      const isFirstInCluster = msgIdx === 0;
                                      const isLastInCluster = msgIdx === cluster.messages.length - 1;
                                      const isSelected = selectedMsgIds.includes(msg.id);
                                      const bubbleShape = getIosBubbleShapeClass(
                                        iosPrefs.bubbleStyle,
                                        isMine,
                                        isFirstInCluster,
                                        isLastInCluster,
                                      );
                                      const reactions = msg.reactions ?? [];

                                      return (
                                        <div
                                          key={msg.clientTempId || msg.id}
                                          id={msg.id > 0 ? `chat-msg-${msg.id}` : undefined}
                                          className={`group relative flex flex-col w-full ${
                                            reactionPickerMsgId === msg.id ? 'z-40' : 'hover:z-30'
                                          } ${isMine ? 'items-end animate-msg-in-right' : 'items-start animate-msg-in-left'} rounded-xl transition-colors ${
                                            isHighlighted ? 'animate-msg-highlight px-1 py-0.5' : ''
                                          } ${selectMode && isSelected ? 'ios-accent-soft px-2 py-1' : ''}`}
                                        >
                                          <div className={`relative flex items-center gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}>
                                            {selectMode && msg.id > 0 && (
                                              <button
                                                type="button"
                                                onClick={() => toggleSelectMsg(msg.id)}
                                                aria-label={isSelected ? 'Batal pilih pesan' : 'Pilih pesan'}
                                                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-all cursor-pointer ${
                                                  isSelected
                                                    ? 'border-transparent ios-accent-bg text-white'
                                                    : 'border-black/25 dark:border-white/30 bg-white dark:bg-[#1C1C1E]'
                                                }`}
                                              >
                                                {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                                              </button>
                                            )}

                                            {/* iOS Bubble with long-press + right-click context menu */}
                                            <div
                                              data-pressing={pressingMsgId === msg.id ? 'true' : undefined}
                                              onPointerDown={(e) => handleMsgPointerDown(e, msg)}
                                              onPointerMove={handleMsgPointerMove}
                                              onPointerUp={cancelLongPress}
                                              onPointerCancel={cancelLongPress}
                                              onPointerLeave={cancelLongPress}
                                              onClick={() => {
                                                if (longPressFiredRef.current) {
                                                  longPressFiredRef.current = false;
                                                  return;
                                                }
                                                if (selectMode && msg.id > 0) {
                                                  toggleSelectMsg(msg.id);
                                                }
                                              }}
                                              onDoubleClick={(e) => {
                                                if (msg.id <= 0 || msg.pending || isEditing || selectMode) return;
                                                e.stopPropagation();
                                                triggerHaptic(iosPrefs.hapticsEnabled, 10);
                                                setReactionPickerMsgId((cur) => (cur === msg.id ? null : msg.id));
                                              }}
                                              onContextMenu={(e) => {
                                                if (msg.id <= 0 || msg.pending || isEditing) return;
                                                e.preventDefault();
                                                cancelLongPress();
                                                triggerHaptic(iosPrefs.hapticsEnabled, 10);
                                                setContextMenuMsg(msg);
                                              }}
                                              className={`ios-pressable-msg ${bubbleShape} ${fontSizeCls} break-words ${
                                                isMine
                                                  ? msg.failed
                                                    ? 'bg-[#FF3B30]/15 text-[#FF3B30] border border-[#FF3B30]/30'
                                                    : 'ios-accent-bg text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                                                  : 'bg-[#E9E9EB] dark:bg-[#262629] text-black dark:text-white'
                                              } ${msg.pending ? 'opacity-70' : ''} ${selectMode ? 'cursor-pointer' : ''}`}
                                            >
                                              {msg.forwardedFromName && (
                                                <div className={`mb-1 flex items-center gap-1 text-[11px] italic ${isMine ? 'text-teal-100/80' : 'text-slate-400'}`}>
                                                  <Forward className="h-3 w-3 shrink-0" />
                                                  <span>Diteruskan dari {msg.forwardedFromName}</span>
                                                </div>
                                              )}

                                              {msg.replyTo && (
                                                <button
                                                  type="button"
                                                  onClick={() => jumpToMessage(msg.replyTo!.id)}
                                                  className={`mb-2 block w-full text-left rounded-lg px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                                                    isMine
                                                      ? 'bg-teal-800/70 text-teal-50 hover:bg-teal-800'
                                                      : 'bg-slate-200/80 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                                                  }`}
                                                >
                                                  <div className="font-semibold text-[11px] opacity-90">
                                                    {msg.replyTo.senderName}
                                                  </div>
                                                  <div className="truncate opacity-80">
                                                    {msg.replyTo.body ||
                                                      (msg.replyTo.hasAttachment ? 'Lampiran' : '')}
                                                  </div>
                                                </button>
                                              )}

                                              {/* View-Once message */}
                                              {msg.isViewOnce ? (
                                                msg.viewOnceOpenedAt ? (
                                                  <div className={`inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs italic ${isMine ? 'bg-teal-800/50 text-teal-100' : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300'}`}>
                                                    <EyeOff className="h-3.5 w-3.5 shrink-0" />
                                                    <span>Media sekali lihat sudah dibuka</span>
                                                  </div>
                                                ) : (
                                                  <button
                                                    type="button"
                                                    onClick={() => void handleOpenViewOnce(msg.id)}
                                                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                                                      isMine
                                                        ? 'border-white/40 bg-teal-800/50 text-white hover:bg-teal-800'
                                                        : 'border-teal-600/50 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200 hover:bg-teal-100'
                                                    }`}
                                                  >
                                                    <Eye className="h-3.5 w-3.5 shrink-0" />
                                                    <span>1× Pesan Sekali Lihat — Ketuk untuk buka</span>
                                                  </button>
                                                )
                                              ) : (
                                                <>
                                                  {msg.attachment && (
                                                    <AttachmentView attachment={msg.attachment} isMine={isMine} />
                                                  )}

                                                  {msg.poll && (
                                                    <PollCard
                                                      poll={msg.poll}
                                                      isMine={isMine}
                                                      onVote={(pollId, optId) => void handleVotePoll(pollId, optId)}
                                                    />
                                                  )}

                                                  {msg.event && (
                                                    <EventCard
                                                      event={msg.event}
                                                      isMine={isMine}
                                                      onRsvp={(evId, status) => void handleRsvpEvent(evId, status)}
                                                    />
                                                  )}

                                                  {isEditing ? (
                                                    <div className="min-w-[220px] space-y-2">
                                                      <textarea
                                                        rows={2}
                                                        autoFocus
                                                        value={editingText}
                                                        onChange={(e) => setEditingText(e.target.value)}
                                                        onKeyDown={(e) => {
                                                          if (e.key === 'Enter' && !e.shiftKey) {
                                                            e.preventDefault();
                                                            handleSaveEdit(msg.id);
                                                          } else if (e.key === 'Escape') {
                                                            setEditingMsgId(null);
                                                          }
                                                        }}
                                                        className="w-full rounded-lg border border-teal-300 bg-white text-slate-900 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 resize-none"
                                                      />
                                                      <div className="flex justify-end gap-1.5">
                                                        <button
                                                          type="button"
                                                          onClick={() => setEditingMsgId(null)}
                                                          className="rounded px-2 py-1 text-xs bg-white/20 text-white hover:bg-white/30 cursor-pointer"
                                                        >
                                                          Batal
                                                        </button>
                                                        <button
                                                          type="button"
                                                          onClick={() => handleSaveEdit(msg.id)}
                                                          className="rounded px-2.5 py-1 text-xs font-medium bg-white text-teal-800 hover:bg-slate-100 cursor-pointer"
                                                        >
                                                          Simpan
                                                        </button>
                                                      </div>
                                                    </div>
                                                  ) : (
                                                    msg.body && !msg.poll && !msg.event && (
                                                      <FormattedText text={msg.body} isMine={isMine} />
                                                    )
                                                  )}
                                                </>
                                              )}

                                              {/* Footer meta inside bubble */}
                                              {(msg.isPinned || msg.isStarred || msg.expiresAt || msg.editedAt || isMine) && !isEditing && (
                                                <div
                                                  className={`mt-1.5 flex items-center justify-end gap-1.5 text-[10px] ${
                                                    isMine ? 'text-teal-100/85' : 'text-slate-400 dark:text-slate-500'
                                                  }`}
                                                >
                                                  {msg.expiresAt && (
                                                    <Clock className="h-2.5 w-2.5 shrink-0 opacity-80" aria-label="Pesan sementara" />
                                                  )}
                                                  {msg.isStarred && (
                                                    <Star className="h-2.5 w-2.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Berbintang" />
                                                  )}
                                                  {msg.isPinned && (
                                                    <Pin className="h-2.5 w-2.5 shrink-0" aria-label="Disematkan" />
                                                  )}
                                                  {msg.editedAt && <span className="italic opacity-90">diedit</span>}
                                                  {isMine && receiptInfo && (
                                                    <ReadReceipt
                                                      info={receiptInfo}
                                                      createdAt={msg.createdAt}
                                                      showLabel={isLatestOutgoing}
                                                    />
                                                  )}
                                                </div>
                                              )}
                                            </div>

                                            {/* Message hover actions toolbar (desktop, seamless hover bridge) */}
                                            {msg.id > 0 && !msg.pending && !isEditing && (
                                              <div
                                                className={`hidden sm:flex absolute top-1/2 -translate-y-1/2 z-30 ${
                                                  isMine ? 'right-full pr-2' : 'left-full pl-2'
                                                } opacity-0 pointer-events-none scale-95 group-hover:opacity-100 group-hover:pointer-events-auto group-hover:scale-100 focus-within:opacity-100 focus-within:pointer-events-auto focus-within:scale-100 transition-all duration-150 shrink-0`}
                                              >
                                                <div className="flex items-center gap-0.5 rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[#2C2C2E]/95 backdrop-blur-xl p-0.5 shadow-[0_6px_20px_rgba(0,0,0,0.12)]">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setReactionPickerMsgId((cur) =>
                                                      cur === msg.id ? null : msg.id,
                                                    )
                                                  }
                                                  aria-label="Beri reaksi emoji"
                                                  title="Reaksi"
                                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                                >
                                                  <SmilePlus className="h-3.5 w-3.5" />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => setReplyTo(msg)}
                                                  aria-label="Balas pesan"
                                                  title="Balas"
                                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                                >
                                                  <Reply className="h-3.5 w-3.5" />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => void handleToggleStar(msg.id)}
                                                  aria-label="Bintangi pesan"
                                                  title={msg.isStarred ? 'Hapus bintang' : 'Bintangi'}
                                                  className={`inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                                                    msg.isStarred ? 'text-amber-500' : 'text-slate-500 dark:text-slate-400'
                                                  }`}
                                                >
                                                  <Star className={`h-3.5 w-3.5 ${msg.isStarred ? 'fill-amber-500' : ''}`} />
                                                </button>
                                                {!msg.isViewOnce && (
                                                  <button
                                                    type="button"
                                                    onClick={() => setForwardMsgId(msg.id)}
                                                    aria-label="Teruskan pesan"
                                                    title="Teruskan"
                                                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                                  >
                                                    <Forward className="h-3.5 w-3.5" />
                                                  </button>
                                                )}
                                                <button
                                                  type="button"
                                                  onClick={() => handleTogglePin(msg.id, !msg.isPinned)}
                                                  aria-label={msg.isPinned ? 'Lepas sematan pesan' : 'Sematkan pesan'}
                                                  title={msg.isPinned ? 'Lepas sematan' : 'Sematkan'}
                                                  className={`inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                                                    msg.isPinned ? 'text-teal-700 dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
                                                  }`}
                                                >
                                                  <Pin className="h-3.5 w-3.5" />
                                                </button>
                                                {(msg.body || msg.attachment) && !msg.isViewOnce && (
                                                  <button
                                                    type="button"
                                                    onClick={() => void handleCopyMessage(msg)}
                                                    aria-label="Salin pesan"
                                                    title="Salin"
                                                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                                  >
                                                    {copiedMsgId === msg.id ? <Check className="h-3.5 w-3.5 text-teal-600" /> : <Copy className="h-3.5 w-3.5" />}
                                                  </button>
                                                )}
                                                {isMine && msg.body && !msg.poll && !msg.event && (
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setEditingMsgId(msg.id);
                                                      setEditingText(msg.body);
                                                    }}
                                                    aria-label="Edit pesan"
                                                    title="Edit"
                                                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                                  >
                                                    <Pencil className="h-3.5 w-3.5" />
                                                  </button>
                                                )}
                                                <button
                                                  type="button"
                                                  onClick={() => setContextMenuMsg(msg)}
                                                  aria-label="Menu pesan lainnya"
                                                  title="Tindakan lainnya"
                                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#8E8E93] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] hover:text-black dark:hover:text-white cursor-pointer"
                                                >
                                                  <MoreHorizontal className="h-3.5 w-3.5" />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    canUserDeleteForEveryone(msg)
                                                      ? void handleDeleteMessage(msg.id)
                                                      : void handleHideForMe(msg.id)
                                                  }
                                                  aria-label={canUserDeleteForEveryone(msg) ? 'Hapus untuk semua' : 'Hapus untuk saya'}
                                                  title={canUserDeleteForEveryone(msg) ? 'Hapus untuk semua' : 'Hapus untuk saya'}
                                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#8E8E93] hover:bg-[#FF3B30]/10 hover:text-[#FF3B30] cursor-pointer"
                                                >
                                                  <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                                </div>
                                              </div>
                                            )}

                                            {/* Quick Emoji Reaction Pop-up Bar (works on desktop click & mobile double-tap) */}
                                            {reactionPickerMsgId === msg.id && msg.id > 0 && !msg.pending && !isEditing && (
                                              <QuickReactionBar
                                                reactions={reactions}
                                                currentUserId={user.id}
                                                align={isMine ? 'right' : 'left'}
                                                onSelect={(emoji) => handleToggleReaction(msg.id, emoji)}
                                                onClose={() => setReactionPickerMsgId(null)}
                                              />
                                            )}

                                            {/* Floating celebratory emoji burst animation */}
                                            {reactionBurst && reactionBurst.msgId === msg.id && (
                                              <span
                                                key={reactionBurst.key}
                                                aria-hidden="true"
                                                className="pointer-events-none absolute left-1/2 -top-2 z-50 text-[30px] leading-none drop-shadow-md animate-ios-emoji-burst select-none"
                                              >
                                                {reactionBurst.emoji}
                                              </span>
                                            )}
                                          </div>

                                          {/* Interactive reaction buttons */}
                                          {reactions.length > 0 && (
                                            <div className={`mt-1 flex flex-wrap gap-1 ${isMine ? 'justify-end' : 'justify-start'}`}>
                                              {reactions.map((rx) => {
                                                const reactedByMe = rx.userIds.includes(user.id);
                                                return (
                                                  <button
                                                    key={rx.emoji}
                                                    type="button"
                                                    onClick={() => handleToggleReaction(msg.id, rx.emoji)}
                                                    aria-label={`Reaksi ${rx.emoji}, ${rx.count} pengguna`}
                                                    aria-pressed={reactedByMe}
                                                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-mono tabular-nums transition-all duration-150 hover:-translate-y-0.5 active:scale-90 animate-reaction-pop cursor-pointer shadow-[0_1px_4px_rgba(0,0,0,0.06)] ${
                                                      reactedByMe
                                                        ? 'ios-accent-border ios-accent-soft ios-accent-text font-semibold'
                                                        : 'border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[#1C1C1E]/95 text-[#3C3C43] dark:text-[#EBEBF5] hover:bg-black/[0.03] dark:hover:bg-white/[0.08]'
                                                    }`}
                                                  >
                                                    <span className="text-[13px] leading-none">{rx.emoji}</span>
                                                    <span>{rx.count}</span>
                                                  </button>
                                                );
                                              })}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                        <div ref={messageEndRef} />
                      </div>
                    )}
                  </div>

                  {/* Typing indicator strip */}
                  <div aria-live="polite" className="min-h-[22px] px-4 sm:px-6 flex items-center bg-white dark:bg-black shrink-0">
                    {iosPrefs.showTypingIndicator && activeTypingLabel && (
                      <div className="flex items-center gap-2 text-xs font-medium ios-accent-text pb-1 animate-fade-in">
                        <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                          <span className="typing-dot h-1.5 w-1.5 rounded-full ios-accent-bg" />
                          <span className="typing-dot typing-dot-2 h-1.5 w-1.5 rounded-full ios-accent-bg" />
                          <span className="typing-dot typing-dot-3 h-1.5 w-1.5 rounded-full ios-accent-bg" />
                        </span>
                        <span>{activeTypingLabel}</span>
                      </div>
                    )}
                  </div>

                  {selectMode ? (
                    <div className="ios-glass border-t border-black/[0.08] dark:border-white/[0.1] px-4 py-3 flex items-center justify-around gap-2 shrink-0 animate-ios-sheet-up">
                      <button
                        type="button"
                        disabled={selectedMsgIds.length === 0}
                        onClick={() => void handleBulkCopy()}
                        className="flex flex-col items-center gap-1 text-[11px] font-medium ios-accent-text disabled:opacity-35 cursor-pointer"
                      >
                        <Copy className="h-5 w-5" /> Salin
                      </button>
                      <button
                        type="button"
                        disabled={selectedMsgIds.length === 0}
                        onClick={() => setBulkForwardIds([...selectedMsgIds])}
                        className="flex flex-col items-center gap-1 text-[11px] font-medium ios-accent-text disabled:opacity-35 cursor-pointer"
                      >
                        <Forward className="h-5 w-5" /> Teruskan
                      </button>
                      <button
                        type="button"
                        disabled={selectedMsgIds.length === 0}
                        onClick={() => void handleBulkStar()}
                        className="flex flex-col items-center gap-1 text-[11px] font-medium text-[#FF9500] disabled:opacity-35 cursor-pointer"
                      >
                        <Star className="h-5 w-5" /> Bintangi
                      </button>
                      <button
                        type="button"
                        disabled={selectedMsgIds.length === 0}
                        onClick={() => void handleBulkDelete(false)}
                        className="flex flex-col items-center gap-1 text-[11px] font-medium text-[#FF3B30] disabled:opacity-35 cursor-pointer"
                      >
                        <CheckSquare className="h-5 w-5" /> Hapus Saya
                      </button>
                      <button
                        type="button"
                        disabled={selectedMsgIds.length === 0}
                        onClick={() => void handleBulkDelete(true)}
                        className="flex flex-col items-center gap-1 text-[11px] font-medium text-[#FF3B30] disabled:opacity-35 cursor-pointer"
                      >
                        <Trash2 className="h-5 w-5" /> Hapus Semua
                      </button>
                    </div>
                  ) : isAdminOnlyBlocked ? (
                    <div className="ios-glass border-t border-black/[0.08] dark:border-white/[0.1] px-4 py-3 text-center text-xs text-[#8E8E93] shrink-0">
                      Hanya pemilik dan admin grup yang dapat mengirim pesan di ruang ini.
                    </div>
                  ) : (
                    <MessageComposer
                      roomId={activeRoom.id}
                      roomName={activeRoom.name}
                      replyTo={replyTo}
                      disabled={wsState === 'offline'}
                      uploading={uploading}
                      isGroupRoom={!activeRoom.isDirect && !activeRoom.isSelfChat}
                      enterToSend={iosPrefs.enterToSend}
                      onCancelReply={() => setReplyTo(null)}
                      onSend={(text, file, opts) => void handleSendMessage(text, file, opts)}
                      onTypingChange={handleTypingChange}
                      onFileError={(msg) => setErrorBanner(msg)}
                      onOpenPoll={() => setPollModalOpen(true)}
                      onOpenEvent={() => setEventModalOpen(true)}
                    />
                  )}
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                  <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-teal-700 dark:text-teal-400 mb-3">
                    <MessageSquareText className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {t('chat.emptyTitle')}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {t('chat.emptySubtitle')}
                  </p>
                </div>
              )}
            </main>

            {/* Info drawer */}
            {infoOpen && activeRoom && (
              <RoomInfoDrawer
                room={activeRoom}
                currentUserId={user.id}
                members={members}
                messages={messages}
                pinnedMessages={pinnedMessages}
                onlineUserIds={onlineUserIds}
                onClose={() => setInfoOpen(false)}
                onEditRoom={() => setEditRoomModalOpen(true)}
                onStartDm={(uid) => void handleStartDmWithUser(uid)}
                onJumpToMessage={(id) => {
                  jumpToMessage(id);
                  if (window.innerWidth < 1024) setInfoOpen(false);
                }}
                onUnpinMessage={(id) => handleTogglePin(id, false)}
                onUpdatePrefs={(patch) => void handleUpdateRoomPrefs(patch)}
                onUpdateSettings={(patch) => void handleUpdateRoomSettings(patch)}
                onMembersChanged={setMembers}
              />
            )}
          </>
        )}

        {activeTab === 'updates' && <UpdatesView user={user} />}

        {activeTab === 'location' && (
          <LocationView user={user} onlineUserIds={onlineUserIds} isDark={isDarkEffective} />
        )}

        {activeTab === 'communities' && (
          <CommunitiesView
            onOpenRoom={(roomId) => {
              void fetchRooms(false).then(() => openRoomDirect(roomId));
            }}
          />
        )}

        {activeTab === 'calls' && (
          <CallsView
            onlineUserIds={onlineUserIds}
            audioPrefs={audioPrefs}
            onOpenAudioSettings={() => setAudioSettingsOpen(true)}
            onStartCall={(partner, callType) => void handleStartCall(partner, callType)}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            user={user}
            theme={theme}
            soundPrefs={soundPrefs}
            iosPrefs={iosPrefs}
            onSetTheme={onSetTheme}
            onChangeSoundPrefs={setSoundPrefs}
            onChangeIosPrefs={setIosPrefs}
            onOpenAudioSettings={() => setAudioSettingsOpen(true)}
            onOpenStarred={() => setStarredModalOpen(true)}
            onLockNow={() => setAppLocked(true)}
            onUserUpdated={handleUserProfileUpdated}
            onSettingsChanged={setUserSettings}
            onLogout={onLogout}
          />
        )}
      </div>

      {/* Authentic iOS translucent frosted bottom tab bar */}
      {showMobileBottomNav && (
        <nav
          aria-label={t('nav.bottomAria')}
          className="lg:hidden ios-glass fixed bottom-0 inset-x-0 z-30 flex h-16 items-center justify-around border-t border-black/[0.08] dark:border-white/[0.12] px-0.5"
        >
          {navItems.map((item) => {
            const active = activeTab === item.key;
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`relative flex flex-col items-center justify-center gap-0.5 ${
                  item.key === 'communities' ? 'flex-[1.28]' : 'flex-1'
                } min-w-0 h-full px-0.5 text-[9.5px] font-medium tracking-[-0.02em] transition-colors cursor-pointer ${
                  active ? 'ios-accent-text' : 'text-[#8E8E93]'
                }`}
              >
                <span className="relative">
                  <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
                  {Boolean(item.badge && item.badge > 0) && (
                    <span className="absolute -top-1.5 -right-2.5 inline-flex min-w-[16px] h-4 items-center justify-center rounded-full ios-accent-bg px-1 text-[9px] font-mono font-bold text-white">
                      {item.badge! > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>
                <span className="whitespace-nowrap leading-tight">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Subtle toast notification */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2 text-xs font-medium shadow-lg animate-fade-in"
        >
          {toastMsg}
        </div>
      )}

      {/* Modals */}
      {createModalOpen && (
        <CreateRoomModal
          onClose={() => setCreateModalOpen(false)}
          onCreated={handleRoomCreated}
        />
      )}
      {editRoomModalOpen && activeRoom && (
        <EditRoomModal
          room={activeRoom}
          onClose={() => setEditRoomModalOpen(false)}
          onUpdated={handleRoomUpdated}
          onDeleted={handleRoomDeleted}
        />
      )}
      {joinModalOpen && (
        <JoinRoomModal
          onClose={() => setJoinModalOpen(false)}
          onJoined={(roomId) => void handleRoomJoined(roomId)}
        />
      )}
      {newDmModalOpen && (
        <NewDmModal
          onlineUserIds={onlineUserIds}
          onClose={() => setNewDmModalOpen(false)}
          onOpened={handleRoomCreated}
        />
      )}
      {profileModalOpen && (
        <ProfileModal
          user={user}
          onClose={() => setProfileModalOpen(false)}
          onUpdated={handleUserProfileUpdated}
        />
      )}
      {globalSearchOpen && (
        <GlobalSearchModal
          onClose={() => setGlobalSearchOpen(false)}
          onSelectRoom={(roomId) => openRoomDirect(roomId)}
          onNavigateTab={(tab) => setActiveTab(tab)}
        />
      )}
      {aiModalOpen && (
        <AiAssistantModal
          activeRoomId={activeTab === 'chats' ? activeRoomId : null}
          activeRoomName={activeTab === 'chats' ? activeRoom?.name : undefined}
          onClose={() => setAiModalOpen(false)}
          onConsentChanged={(consent) =>
            setUserSettings((prev) => (prev ? { ...prev, aiConsent: consent } : prev))
          }
        />
      )}
      {pollModalOpen && (
        <CreatePollModal
          onClose={() => setPollModalOpen(false)}
          onSubmit={handleCreatePoll}
        />
      )}
      {eventModalOpen && (
        <CreateEventModal
          onClose={() => setEventModalOpen(false)}
          onSubmit={handleCreateEvent}
        />
      )}
      {forwardMsgId !== null && (
        <ForwardModal
          rooms={rooms}
          currentRoomId={activeRoomId ?? -1}
          onClose={() => setForwardMsgId(null)}
          onForward={(targetRoomId) => void handleForwardMessage(targetRoomId)}
        />
      )}
      {lockedRoomPrompt && (
        <ChatLockPinModal
          title={`Buka "${lockedRoomPrompt.name}"`}
          onClose={() => setLockedRoomPrompt(null)}
          onUnlocked={() => {
            const rid = lockedRoomPrompt.id;
            setUnlockedRoomIds((prev) => (prev.includes(rid) ? prev : [...prev, rid]));
            setLockedRoomPrompt(null);
            openRoomDirect(rid);
          }}
        />
      )}
      {viewOncePayload && (
        <ViewOnceModal
          payload={viewOncePayload}
          onClose={() => setViewOncePayload(null)}
        />
      )}
      {activeCall && (
        <CallOverlay
          session={activeCall}
          remoteStream={remoteStream}
          localStream={localStream}
          speakerId={audioPrefs.speakerId}
          notice={callNotice}
          onAccept={() => void handleAcceptCall()}
          onDecline={handleDeclineCall}
          onHangup={handleHangupCall}
          onToggleAudio={handleToggleCallAudio}
          onToggleVideo={handleToggleCallVideo}
          onShareScreen={() => void handleShareScreen()}
        />
      )}
      <AudioSettingsDrawer
        open={audioSettingsOpen}
        prefs={audioPrefs}
        onSave={(next) => {
          setAudioPrefs(next);
          showToast('Pengaturan perangkat audio disimpan.');
        }}
        onClose={() => setAudioSettingsOpen(false)}
      />

      {contextMenuMsg && (
        <MessageContextMenu
          message={contextMenuMsg}
          isMine={contextMenuMsg.sender.id === user.id}
          canDeleteForEveryone={canUserDeleteForEveryone(contextMenuMsg)}
          currentUserId={user.id}
          onClose={() => setContextMenuMsg(null)}
          onReact={(emoji) => handleToggleReaction(contextMenuMsg.id, emoji)}
          onReply={() => setReplyTo(contextMenuMsg)}
          onCopy={() => void handleCopyMessage(contextMenuMsg)}
          onEdit={() => {
            setEditingMsgId(contextMenuMsg.id);
            setEditingText(contextMenuMsg.body);
          }}
          onForward={() => setForwardMsgId(contextMenuMsg.id)}
          onTogglePin={() => handleTogglePin(contextMenuMsg.id, !contextMenuMsg.isPinned)}
          onToggleStar={() => void handleToggleStar(contextMenuMsg.id)}
          onInfo={() => setInfoModalMsg(contextMenuMsg)}
          onSelectMultiple={() => {
            setSelectMode(true);
            setSelectedMsgIds([contextMenuMsg.id]);
          }}
          onDeleteForMe={() => void handleHideForMe(contextMenuMsg.id)}
          onDeleteForEveryone={() => void handleDeleteMessage(contextMenuMsg.id)}
        />
      )}

      {infoModalMsg && (
        <MessageInfoModal
          message={infoModalMsg}
          currentUserId={user.id}
          members={members}
          onClose={() => setInfoModalMsg(null)}
        />
      )}

      {starredModalOpen && (
        <StarredMessagesModal
          onClose={() => setStarredModalOpen(false)}
          onSelectRoom={(roomId) => openRoomDirect(roomId)}
        />
      )}

      {bulkForwardIds && (
        <ForwardModal
          rooms={rooms}
          currentRoomId={activeRoomId ?? -1}
          onClose={() => setBulkForwardIds(null)}
          onForward={(targetRoomId) => void handleForwardMultiple(targetRoomId, bulkForwardIds)}
        />
      )}

      {appLocked && user.hasChatLockPin && (
        <AppLockOverlay onUnlocked={() => setAppLocked(false)} />
      )}
    </div>
  );
}
