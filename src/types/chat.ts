export type NavTab = 'chats' | 'updates' | 'location' | 'communities' | 'calls' | 'settings';

export type ChatFilter =
  | 'all'
  | 'unread'
  | 'groups'
  | 'direct'
  | 'favorites'
  | 'archived'
  | 'locked';

export interface UserProfile {
  id: number;
  uid: string;
  email: string | null;
  phoneNumber: string | null;
  username?: string | null;
  about?: string;
  displayName: string;
  avatarUrl: string | null;
  authProvider: 'google' | 'phone' | string;
  hasTwoFactorPin?: boolean;
  hasChatLockPin?: boolean;
}

export interface DirectoryUser {
  id: number;
  uid: string;
  username?: string | null;
  about?: string;
  displayName: string;
  avatarUrl: string | null;
  authProvider: string;
}

export interface RoomSummary {
  id: number;
  slug: string;
  name: string;
  description: string;
  isPrivate: boolean;
  isDirect: boolean;
  isSelfChat?: boolean;
  adminOnly?: boolean;
  disappearingSeconds?: number | null;
  communityId?: number | null;
  createdById: number | null;
  inviteCode: string | null;
  dmPartner?: DirectoryUser | null;
  memberCount: number;
  unreadCount: number;
  myRole?: string;
  isArchived?: boolean;
  isMuted?: boolean;
  isPinned?: boolean;
  isFavorite?: boolean;
  isLocked?: boolean;
  lastMessage: {
    id: number;
    body: string;
    senderName: string;
    senderId: number;
    createdAt: string;
    hasAttachment?: boolean;
    messageType?: string;
  } | null;
  updatedAt: string;
}

export interface RoomMember {
  id: number;
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  authProvider: string;
  role: string;
  lastReadAt: string;
  lastSeenAt: string;
}

export type WsConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export interface PollOptionDTO {
  id: number;
  label: string;
  position: number;
  voteCount: number;
  voterIds: number[];
  votedByMe: boolean;
}

export interface PollDTO {
  id: number;
  roomId: number;
  messageId: number;
  question: string;
  allowMultiple: boolean;
  totalVotes: number;
  createdAt: string;
  options: PollOptionDTO[];
}

export interface EventRsvpDTO {
  userId: number;
  displayName: string;
  status: 'going' | 'maybe' | 'declined' | string;
}

export interface GroupEventDTO {
  id: number;
  roomId: number;
  messageId: number;
  title: string;
  description: string;
  location: string;
  eventAt: string;
  createdAt: string;
  rsvps: EventRsvpDTO[];
  myStatus: string | null;
}

export interface StatusUpdateDTO {
  id: number;
  userId: number;
  author: DirectoryUser;
  type: 'text' | 'image' | string;
  body: string;
  bgColor: string;
  hasMedia: boolean;
  mediaMime: string | null;
  audience: string;
  expiresAt: string;
  createdAt: string;
  viewCount: number;
  viewedByMe: boolean;
  myReaction: string | null;
  reactions: Array<{ emoji: string; count: number }>;
  viewers?: Array<{ id: number; displayName: string; viewedAt: string }>;
}

export interface ChannelSummaryDTO {
  id: number;
  slug: string;
  name: string;
  description: string;
  isPrivate: boolean;
  createdById: number | null;
  followerCount: number;
  isFollowing: boolean;
  myRole: string | null;
  createdAt: string;
  lastPost: {
    id: number;
    body: string;
    createdAt: string;
  } | null;
}

export interface ChannelPostDTO {
  id: number;
  channelId: number;
  authorName: string;
  body: string;
  hasMedia: boolean;
  mediaMime: string | null;
  createdAt: string;
  reactions: Array<{ emoji: string; count: number; reactedByMe: boolean }>;
}

export interface CommunitySummaryDTO {
  id: number;
  slug: string;
  name: string;
  description: string;
  isPrivate: boolean;
  inviteCode: string | null;
  createdById: number | null;
  memberCount: number;
  linkedRoomCount: number;
  isMember: boolean;
  myRole: string | null;
  createdAt: string;
  lastAnnouncement: {
    id: number;
    body: string;
    authorName: string;
    createdAt: string;
  } | null;
}

export interface CommunityDetailDTO extends CommunitySummaryDTO {
  rooms: Array<{
    id: number;
    name: string;
    description: string;
    isPrivate: boolean;
    memberCount: number;
  }>;
  announcements: Array<{
    id: number;
    body: string;
    authorId: number;
    authorName: string;
    createdAt: string;
  }>;
}

export interface CallLogDTO {
  id: number;
  callerId: number;
  calleeId: number | null;
  roomId: number | null;
  callType: 'voice' | 'video' | string;
  status: 'ringing' | 'answered' | 'missed' | 'declined' | 'ended' | string;
  durationSeconds: number;
  startedAt: string;
  endedAt: string | null;
  direction: 'outgoing' | 'incoming';
  partner: DirectoryUser | null;
}

export interface UserPrivacySettingsDTO {
  readReceipts: boolean;
  lastSeenVisibility: 'everyone' | 'contacts' | 'nobody' | string;
  onlineVisibility: 'everyone' | 'contacts' | 'nobody' | string;
  photoVisibility: 'everyone' | 'contacts' | 'nobody' | string;
  aboutVisibility: 'everyone' | 'contacts' | 'nobody' | string;
  aiConsent: boolean;
  themePreference: 'light' | 'dark' | 'system' | string;
  wallpaper: 'clean' | 'sand' | 'teal' | 'grid' | string;
  fontSize: 'small' | 'normal' | 'large' | string;
}

export interface UserSessionDTO {
  id: number;
  sessionId: string;
  deviceLabel: string;
  userAgent: string;
  lastActiveAt: string;
  revokedAt: string | null;
  createdAt: string;
  isCurrent: boolean;
}

export interface StorageStatsDTO {
  messageCount: number;
  attachmentCount: number;
  totalAttachmentBytes: number;
  roomCount: number;
  starredCount: number;
  statusCount: number;
  callCount: number;
}

export interface AiMessageDTO {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface GlobalSearchResultsDTO {
  rooms: Array<{ id: number; name: string; description: string; isDirect: boolean }>;
  messages: Array<{
    id: number;
    roomId: number;
    roomName: string;
    senderName: string;
    body: string;
    createdAt: string;
  }>;
  channels: Array<{ id: number; name: string; description: string; isFollowing: boolean }>;
  communities: Array<{ id: number; name: string; description: string; isMember: boolean }>;
}
