import crypto from 'node:crypto';
import { and, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aiConversations,
  blockedUsers,
  calls,
  channelFollowers,
  channelPostReactions,
  channelPosts,
  channels,
  communities,
  communityAnnouncements,
  communityMembers,
  eventRsvps,
  groupEvents,
  messageHiddenFor,
  messageStars,
  messages,
  pollOptions,
  pollVotes,
  polls,
  roomMembers,
  rooms,
  statusReactions,
  statusUpdates,
  statusViews,
  userPrivacySettings,
  userSessions,
  users,
} from './schema.ts';
import { generateInviteCode, joinRoomMember } from './queries.ts';
import { slugifyRoomName } from '../utils/chatLogic.ts';
import type {
  AiMessageDTO,
  CallLogDTO,
  ChannelPostDTO,
  ChannelSummaryDTO,
  CommunityDetailDTO,
  CommunitySummaryDTO,
  GlobalSearchResultsDTO,
  GroupEventDTO,
  PollDTO,
  StatusUpdateDTO,
  StorageStatsDTO,
  UserPrivacySettingsDTO,
  UserSessionDTO,
} from '../types/chat.ts';

function wrapError(context: string, error: unknown): never {
  console.error(`Social DB error (${context}):`, error);
  throw new Error('Gagal memproses data di server. Silakan coba lagi sebentar.', {
    cause: error,
  });
}

// ---------- Password / PIN hashing via scrypt ----------
export function hashPin(pin: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin, salt, 32).toString('hex');
  return { hash, salt };
}

export function verifyPin(pin: string, hash: string | null, salt: string | null): boolean {
  if (!hash || !salt) return false;
  const candidate = crypto.scryptSync(pin, salt, 32);
  const stored = Buffer.from(hash, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

// ---------- Self-chat & Room Member Preferences ----------
export async function getOrCreateSelfChat(userId: number, displayName: string) {
  try {
    const slug = `self-${userId}`;
    const [existing] = await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1);
    if (existing) {
      await joinRoomMember(existing.id, userId, 'owner');
      return existing;
    }
    const [created] = await db
      .insert(rooms)
      .values({
        slug,
        name: `Catatan Saya (${displayName.slice(0, 32)})`,
        description: 'Ruang pribadi untuk catatan, draf pesan, dan tautan penting Anda.',
        isPrivate: true,
        isDirect: false,
        isSelfChat: true,
        inviteCode: null,
        createdById: userId,
      })
      .onConflictDoNothing({ target: rooms.slug })
      .returning();

    const room =
      created || (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];
    await joinRoomMember(room.id, userId, 'owner');
    return room;
  } catch (error) {
    wrapError('getOrCreateSelfChat', error);
  }
}

export async function updateRoomMemberPrefs(
  roomId: number,
  userId: number,
  prefs: Partial<{
    isArchived: boolean;
    isMuted: boolean;
    isPinned: boolean;
    isFavorite: boolean;
    isLocked: boolean;
  }>,
) {
  try {
    await joinRoomMember(roomId, userId, 'member');
    const [updated] = await db
      .update(roomMembers)
      .set(prefs)
      .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, userId)))
      .returning();
    return updated ?? null;
  } catch (error) {
    wrapError('updateRoomMemberPrefs', error);
  }
}

export async function updateRoomAdvancedSettings(
  roomId: number,
  updates: Partial<{
    adminOnly: boolean;
    disappearingSeconds: number | null;
    communityId: number | null;
  }>,
) {
  try {
    const [updated] = await db
      .update(rooms)
      .set(updates)
      .where(eq(rooms.id, roomId))
      .returning();
    return updated ?? null;
  } catch (error) {
    wrapError('updateRoomAdvancedSettings', error);
  }
}

export async function getMemberRole(roomId: number, userId: number): Promise<string | null> {
  const [row] = await db
    .select({ role: roomMembers.role })
    .from(roomMembers)
    .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, userId)))
    .limit(1);
  return row?.role ?? null;
}

export async function updateMemberRole(roomId: number, targetUserId: number, role: 'admin' | 'member') {
  try {
    const [updated] = await db
      .update(roomMembers)
      .set({ role })
      .where(
        and(
          eq(roomMembers.roomId, roomId),
          eq(roomMembers.userId, targetUserId),
          ne(roomMembers.role, 'owner'),
        ),
      )
      .returning();
    return updated ?? null;
  } catch (error) {
    wrapError('updateMemberRole', error);
  }
}

export async function removeRoomMember(roomId: number, targetUserId: number): Promise<boolean> {
  try {
    const [removed] = await db
      .delete(roomMembers)
      .where(
        and(
          eq(roomMembers.roomId, roomId),
          eq(roomMembers.userId, targetUserId),
          ne(roomMembers.role, 'owner'),
        ),
      )
      .returning({ id: roomMembers.id });
    return Boolean(removed);
  } catch (error) {
    wrapError('removeRoomMember', error);
  }
}

// ---------- Stars, Delete-for-me, View-Once, Forward ----------
export async function toggleMessageStar(messageId: number, userId: number): Promise<boolean> {
  try {
    const [existing] = await db
      .select({ id: messageStars.id })
      .from(messageStars)
      .where(and(eq(messageStars.messageId, messageId), eq(messageStars.userId, userId)))
      .limit(1);
    if (existing) {
      await db.delete(messageStars).where(eq(messageStars.id, existing.id));
      return false;
    }
    await db
      .insert(messageStars)
      .values({ messageId, userId })
      .onConflictDoNothing();
    return true;
  } catch (error) {
    wrapError('toggleMessageStar', error);
  }
}

export async function getStarredMessagesForUser(userId: number, roomId?: number) {
  try {
    const rows = await db
      .select({
        id: messages.id,
        roomId: messages.roomId,
        roomName: rooms.name,
        body: messages.body,
        senderName: users.displayName,
        createdAt: messages.createdAt,
        starredAt: messageStars.createdAt,
        attachmentName: messages.attachmentName,
      })
      .from(messageStars)
      .innerJoin(messages, eq(messageStars.messageId, messages.id))
      .innerJoin(rooms, eq(messages.roomId, rooms.id))
      .innerJoin(users, eq(messages.userId, users.id))
      .where(
        roomId
          ? and(eq(messageStars.userId, userId), eq(messages.roomId, roomId), isNull(messages.deletedAt))
          : and(eq(messageStars.userId, userId), isNull(messages.deletedAt)),
      )
      .orderBy(desc(messageStars.createdAt))
      .limit(100);

    return rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      starredAt: r.starredAt.toISOString(),
    }));
  } catch (error) {
    wrapError('getStarredMessagesForUser', error);
  }
}

export async function hideMessageForUser(messageId: number, userId: number): Promise<void> {
  try {
    await db
      .insert(messageHiddenFor)
      .values({ messageId, userId })
      .onConflictDoNothing();
  } catch (error) {
    wrapError('hideMessageForUser', error);
  }
}

export async function markViewOnceOpened(messageId: number) {
  try {
    const [row] = await db
      .select({
        id: messages.id,
        roomId: messages.roomId,
        body: messages.body,
        attachmentName: messages.attachmentName,
        attachmentMime: messages.attachmentMime,
        attachmentData: messages.attachmentData,
        isViewOnce: messages.isViewOnce,
        viewOnceOpenedAt: messages.viewOnceOpenedAt,
      })
      .from(messages)
      .where(and(eq(messages.id, messageId), isNull(messages.deletedAt)))
      .limit(1);

    if (!row || !row.isViewOnce) return null;
    if (row.viewOnceOpenedAt) {
      return { alreadyOpened: true as const, openedAt: row.viewOnceOpenedAt.toISOString() };
    }
    const now = new Date();
    await db
      .update(messages)
      .set({ viewOnceOpenedAt: now })
      .where(eq(messages.id, messageId));
    return {
      alreadyOpened: false as const,
      openedAt: now.toISOString(),
      body: row.body,
      attachmentName: row.attachmentName,
      attachmentMime: row.attachmentMime,
      attachmentData: row.attachmentData,
    };
  } catch (error) {
    wrapError('markViewOnceOpened', error);
  }
}

// ---------- Polls ----------
export async function hydratePollsMap(
  pollIdsByMsgId: Map<number, number>,
  viewerUserId: number,
): Promise<Map<number, PollDTO>> {
  const result = new Map<number, PollDTO>();
  if (pollIdsByMsgId.size === 0) return result;
  const pollIds = Array.from(new Set(pollIdsByMsgId.values()));

  const pollRows = await db.select().from(polls).where(inArray(polls.id, pollIds));
  const optionRows = await db
    .select()
    .from(pollOptions)
    .where(inArray(pollOptions.pollId, pollIds))
    .orderBy(pollOptions.position, pollOptions.id);
  const voteRows = await db.select().from(pollVotes).where(inArray(pollVotes.pollId, pollIds));

  for (const p of pollRows) {
    const opts = optionRows
      .filter((o) => o.pollId === p.id)
      .map((o) => {
        const voters = voteRows.filter((v) => v.optionId === o.id).map((v) => v.userId);
        return {
          id: o.id,
          label: o.label,
          position: o.position,
          voteCount: voters.length,
          voterIds: voters,
          votedByMe: voters.includes(viewerUserId),
        };
      });
    const totalVotes = new Set(voteRows.filter((v) => v.pollId === p.id).map((v) => v.userId)).size;
    result.set(p.messageId, {
      id: p.id,
      roomId: p.roomId,
      messageId: p.messageId,
      question: p.question,
      allowMultiple: p.allowMultiple,
      totalVotes,
      createdAt: p.createdAt.toISOString(),
      options: opts,
    });
  }
  return result;
}

export async function createPollMessage(params: {
  roomId: number;
  userId: number;
  question: string;
  options: string[];
  allowMultiple: boolean;
}) {
  try {
    const [msg] = await db
      .insert(messages)
      .values({
        roomId: params.roomId,
        userId: params.userId,
        body: params.question.trim().slice(0, 200),
        messageType: 'poll',
      })
      .returning();

    const [poll] = await db
      .insert(polls)
      .values({
        roomId: params.roomId,
        messageId: msg.id,
        createdById: params.userId,
        question: params.question.trim().slice(0, 200),
        allowMultiple: params.allowMultiple,
      })
      .returning();

    for (let i = 0; i < params.options.length; i += 1) {
      await db.insert(pollOptions).values({
        pollId: poll.id,
        label: params.options[i].trim().slice(0, 100),
        position: i,
      });
    }

    await db.update(rooms).set({ updatedAt: new Date() }).where(eq(rooms.id, params.roomId));
    return { messageId: msg.id, pollId: poll.id };
  } catch (error) {
    wrapError('createPollMessage', error);
  }
}

export async function getPollDTO(pollId: number, viewerUserId: number): Promise<PollDTO | null> {
  const [p] = await db.select().from(polls).where(eq(polls.id, pollId)).limit(1);
  if (!p) return null;
  const map = await hydratePollsMap(new Map([[p.messageId, p.id]]), viewerUserId);
  return map.get(p.messageId) ?? null;
}

export async function voteInPoll(pollId: number, optionId: number, userId: number) {
  try {
    const [poll] = await db.select().from(polls).where(eq(polls.id, pollId)).limit(1);
    if (!poll) return null;
    const [opt] = await db
      .select()
      .from(pollOptions)
      .where(and(eq(pollOptions.id, optionId), eq(pollOptions.pollId, pollId)))
      .limit(1);
    if (!opt) return null;

    const [existing] = await db
      .select()
      .from(pollVotes)
      .where(
        and(
          eq(pollVotes.pollId, pollId),
          eq(pollVotes.optionId, optionId),
          eq(pollVotes.userId, userId),
        ),
      )
      .limit(1);

    if (existing) {
      await db.delete(pollVotes).where(eq(pollVotes.id, existing.id));
    } else {
      if (!poll.allowMultiple) {
        await db
          .delete(pollVotes)
          .where(and(eq(pollVotes.pollId, pollId), eq(pollVotes.userId, userId)));
      }
      await db.insert(pollVotes).values({ pollId, optionId, userId }).onConflictDoNothing();
    }

    const dto = await getPollDTO(pollId, userId);
    return { roomId: poll.roomId, poll: dto };
  } catch (error) {
    wrapError('voteInPoll', error);
  }
}

// ---------- Group Events ----------
export async function hydrateEventsMap(
  eventIdsByMsgId: Map<number, number>,
  viewerUserId: number,
): Promise<Map<number, GroupEventDTO>> {
  const result = new Map<number, GroupEventDTO>();
  if (eventIdsByMsgId.size === 0) return result;
  const eventIds = Array.from(new Set(eventIdsByMsgId.values()));

  const eventRows = await db.select().from(groupEvents).where(inArray(groupEvents.id, eventIds));
  const rsvpRows = await db
    .select({
      eventId: eventRsvps.eventId,
      userId: eventRsvps.userId,
      status: eventRsvps.status,
      displayName: users.displayName,
    })
    .from(eventRsvps)
    .innerJoin(users, eq(eventRsvps.userId, users.id))
    .where(inArray(eventRsvps.eventId, eventIds));

  for (const ev of eventRows) {
    const rsvps = rsvpRows
      .filter((r) => r.eventId === ev.id)
      .map((r) => ({ userId: r.userId, displayName: r.displayName, status: r.status }));
    const mine = rsvps.find((r) => r.userId === viewerUserId);
    result.set(ev.messageId, {
      id: ev.id,
      roomId: ev.roomId,
      messageId: ev.messageId,
      title: ev.title,
      description: ev.description,
      location: ev.location,
      eventAt: ev.eventAt.toISOString(),
      createdAt: ev.createdAt.toISOString(),
      rsvps,
      myStatus: mine?.status ?? null,
    });
  }
  return result;
}

export async function createEventMessage(params: {
  roomId: number;
  userId: number;
  title: string;
  description: string;
  location: string;
  eventAt: Date;
}) {
  try {
    const [msg] = await db
      .insert(messages)
      .values({
        roomId: params.roomId,
        userId: params.userId,
        body: params.title.trim().slice(0, 140),
        messageType: 'event',
      })
      .returning();

    const [ev] = await db
      .insert(groupEvents)
      .values({
        roomId: params.roomId,
        messageId: msg.id,
        createdById: params.userId,
        title: params.title.trim().slice(0, 140),
        description: params.description.trim().slice(0, 400),
        location: params.location.trim().slice(0, 160),
        eventAt: params.eventAt,
      })
      .returning();

    await db
      .insert(eventRsvps)
      .values({ eventId: ev.id, userId: params.userId, status: 'going' })
      .onConflictDoNothing();

    await db.update(rooms).set({ updatedAt: new Date() }).where(eq(rooms.id, params.roomId));
    return { messageId: msg.id, eventId: ev.id };
  } catch (error) {
    wrapError('createEventMessage', error);
  }
}

export async function getEventDTO(eventId: number, viewerUserId: number): Promise<GroupEventDTO | null> {
  const [ev] = await db.select().from(groupEvents).where(eq(groupEvents.id, eventId)).limit(1);
  if (!ev) return null;
  const map = await hydrateEventsMap(new Map([[ev.messageId, ev.id]]), viewerUserId);
  return map.get(ev.messageId) ?? null;
}

export async function rsvpGroupEvent(
  eventId: number,
  userId: number,
  status: 'going' | 'maybe' | 'declined',
) {
  try {
    const [ev] = await db.select().from(groupEvents).where(eq(groupEvents.id, eventId)).limit(1);
    if (!ev) return null;
    await db
      .insert(eventRsvps)
      .values({ eventId, userId, status, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: [eventRsvps.eventId, eventRsvps.userId],
        set: { status, updatedAt: new Date() },
      });
    const dto = await getEventDTO(eventId, userId);
    return { roomId: ev.roomId, event: dto };
  } catch (error) {
    wrapError('rsvpGroupEvent', error);
  }
}

// ---------- Status Updates (24h TTL) ----------
export async function listActiveStatuses(viewerId: number): Promise<StatusUpdateDTO[]> {
  try {
    const now = new Date();
    const rows = await db
      .select({
        id: statusUpdates.id,
        userId: statusUpdates.userId,
        type: statusUpdates.type,
        body: statusUpdates.body,
        bgColor: statusUpdates.bgColor,
        mediaMime: statusUpdates.mediaMime,
        hasMedia: sql<boolean>`${statusUpdates.mediaData} IS NOT NULL`,
        audience: statusUpdates.audience,
        expiresAt: statusUpdates.expiresAt,
        createdAt: statusUpdates.createdAt,
        authorUid: users.uid,
        authorName: users.displayName,
        authorAvatar: users.avatarUrl,
        authorProvider: users.authProvider,
      })
      .from(statusUpdates)
      .innerJoin(users, eq(statusUpdates.userId, users.id))
      .where(gt(statusUpdates.expiresAt, now))
      .orderBy(desc(statusUpdates.createdAt))
      .limit(100);

    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);

    const viewRows = await db
      .select({
        statusId: statusViews.statusId,
        viewerId: statusViews.viewerId,
        displayName: users.displayName,
        viewedAt: statusViews.viewedAt,
      })
      .from(statusViews)
      .innerJoin(users, eq(statusViews.viewerId, users.id))
      .where(inArray(statusViews.statusId, ids));

    const rxRows = await db
      .select()
      .from(statusReactions)
      .where(inArray(statusReactions.statusId, ids));

    return rows.map((r) => {
      const views = viewRows.filter((v) => v.statusId === r.id);
      const rxs = rxRows.filter((x) => x.statusId === r.id);
      const rxCounts = new Map<string, number>();
      for (const x of rxs) {
        rxCounts.set(x.emoji, (rxCounts.get(x.emoji) ?? 0) + 1);
      }
      const myRx = rxs.find((x) => x.userId === viewerId)?.emoji ?? null;
      return {
        id: r.id,
        userId: r.userId,
        author: {
          id: r.userId,
          uid: r.authorUid,
          displayName: r.authorName,
          avatarUrl: r.authorAvatar,
          authProvider: r.authorProvider,
        },
        type: r.type,
        body: r.body,
        bgColor: r.bgColor,
        hasMedia: Boolean(r.hasMedia),
        mediaMime: r.mediaMime,
        audience: r.audience,
        expiresAt: r.expiresAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
        viewCount: views.length,
        viewedByMe: views.some((v) => v.viewerId === viewerId) || r.userId === viewerId,
        myReaction: myRx,
        reactions: Array.from(rxCounts.entries()).map(([emoji, count]) => ({ emoji, count })),
        ...(r.userId === viewerId
          ? {
              viewers: views.map((v) => ({
                id: v.viewerId,
                displayName: v.displayName,
                viewedAt: v.viewedAt.toISOString(),
              })),
            }
          : {}),
      };
    });
  } catch (error) {
    wrapError('listActiveStatuses', error);
  }
}

export async function createStatusUpdate(params: {
  userId: number;
  type: 'text' | 'image';
  body: string;
  bgColor: string;
  mediaData?: string | null;
  mediaMime?: string | null;
  audience?: string;
}) {
  try {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const [row] = await db
      .insert(statusUpdates)
      .values({
        userId: params.userId,
        type: params.type,
        body: params.body.trim().slice(0, 500),
        bgColor: params.bgColor || '#0f766e',
        mediaData: params.mediaData ?? null,
        mediaMime: params.mediaMime ?? null,
        audience: params.audience ?? 'all',
        expiresAt,
      })
      .returning();
    return row;
  } catch (error) {
    wrapError('createStatusUpdate', error);
  }
}

export async function getStatusMedia(statusId: number) {
  const [row] = await db
    .select({
      mediaData: statusUpdates.mediaData,
      mediaMime: statusUpdates.mediaMime,
      expiresAt: statusUpdates.expiresAt,
    })
    .from(statusUpdates)
    .where(eq(statusUpdates.id, statusId))
    .limit(1);
  if (!row || !row.mediaData || row.expiresAt.getTime() <= Date.now()) return null;
  return row;
}

export async function recordStatusView(statusId: number, viewerId: number) {
  await db
    .insert(statusViews)
    .values({ statusId, viewerId })
    .onConflictDoNothing();
}

export async function reactToStatus(statusId: number, userId: number, emoji: string) {
  await db
    .insert(statusReactions)
    .values({ statusId, userId, emoji })
    .onConflictDoUpdate({
      target: [statusReactions.statusId, statusReactions.userId],
      set: { emoji, createdAt: new Date() },
    });
}

export async function deleteStatusUpdate(statusId: number, userId: number): Promise<boolean> {
  const [deleted] = await db
    .delete(statusUpdates)
    .where(and(eq(statusUpdates.id, statusId), eq(statusUpdates.userId, userId)))
    .returning({ id: statusUpdates.id });
  return Boolean(deleted);
}

// ---------- Channels ----------
export const DEFAULT_CHANNELS = [
  {
    slug: 'kabar-obrol',
    name: 'Kabar Obrol',
    description: 'Pembaruan fitur terbaru, tips penggunaan, dan catatan rilis aplikasi Obrol.',
  },
  {
    slug: 'komunitas-kreator',
    name: 'Catatan Teknologi',
    description: 'Ringkasan perkembangan perangkat lunak, desain, dan tren digital harian.',
  },
];

let defaultChannelsSeeded = false;
export async function ensureDefaultChannels(): Promise<void> {
  if (defaultChannelsSeeded) return;
  for (const ch of DEFAULT_CHANNELS) {
    await db
      .insert(channels)
      .values({ slug: ch.slug, name: ch.name, description: ch.description, isPrivate: false })
      .onConflictDoNothing({ target: channels.slug });
  }
  defaultChannelsSeeded = true;
}

export async function listChannels(userId: number, query = ''): Promise<ChannelSummaryDTO[]> {
  try {
    await ensureDefaultChannels();
    const pattern = query.trim() ? `%${query.trim()}%` : null;

    const rows = await db
      .select()
      .from(channels)
      .where(
        pattern
          ? sql`(${channels.isPrivate} = false AND (${channels.name} ILIKE ${pattern} OR ${channels.description} ILIKE ${pattern}))`
          : sql`${channels.isPrivate} = false OR ${channels.createdById} = ${userId}`,
      )
      .orderBy(desc(channels.createdAt))
      .limit(50);

    const results: ChannelSummaryDTO[] = [];
    for (const ch of rows) {
      const [cnt] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(channelFollowers)
        .where(eq(channelFollowers.channelId, ch.id));
      const [me] = await db
        .select({ role: channelFollowers.role })
        .from(channelFollowers)
        .where(and(eq(channelFollowers.channelId, ch.id), eq(channelFollowers.userId, userId)))
        .limit(1);
      const [lastPost] = await db
        .select({
          id: channelPosts.id,
          body: channelPosts.body,
          createdAt: channelPosts.createdAt,
        })
        .from(channelPosts)
        .where(eq(channelPosts.channelId, ch.id))
        .orderBy(desc(channelPosts.createdAt))
        .limit(1);

      results.push({
        id: ch.id,
        slug: ch.slug,
        name: ch.name,
        description: ch.description,
        isPrivate: ch.isPrivate,
        createdById: ch.createdById,
        followerCount: cnt?.count ?? 0,
        isFollowing: Boolean(me),
        myRole: me?.role ?? (ch.createdById === userId ? 'owner' : null),
        createdAt: ch.createdAt.toISOString(),
        lastPost: lastPost
          ? { id: lastPost.id, body: lastPost.body, createdAt: lastPost.createdAt.toISOString() }
          : null,
      });
    }
    return results;
  } catch (error) {
    wrapError('listChannels', error);
  }
}

export async function createChannel(params: {
  name: string;
  description: string;
  isPrivate: boolean;
  createdById: number;
}) {
  const slug = `${slugifyRoomName(params.name)}-${crypto.randomBytes(2).toString('hex')}`;
  const [ch] = await db
    .insert(channels)
    .values({
      slug,
      name: params.name.trim().slice(0, 64),
      description: params.description.trim().slice(0, 220),
      isPrivate: params.isPrivate,
      createdById: params.createdById,
    })
    .returning();
  await db
    .insert(channelFollowers)
    .values({ channelId: ch.id, userId: params.createdById, role: 'owner' })
    .onConflictDoNothing();
  return ch;
}

export async function toggleFollowChannel(channelId: number, userId: number): Promise<boolean> {
  const [existing] = await db
    .select()
    .from(channelFollowers)
    .where(and(eq(channelFollowers.channelId, channelId), eq(channelFollowers.userId, userId)))
    .limit(1);
  if (existing) {
    if (existing.role === 'owner') return true;
    await db.delete(channelFollowers).where(eq(channelFollowers.id, existing.id));
    return false;
  }
  await db
    .insert(channelFollowers)
    .values({ channelId, userId, role: 'follower' })
    .onConflictDoNothing();
  return true;
}

export async function listChannelPosts(channelId: number, userId: number): Promise<ChannelPostDTO[]> {
  const rows = await db
    .select({
      id: channelPosts.id,
      channelId: channelPosts.channelId,
      authorName: users.displayName,
      body: channelPosts.body,
      hasMedia: sql<boolean>`${channelPosts.mediaData} IS NOT NULL`,
      mediaMime: channelPosts.mediaMime,
      createdAt: channelPosts.createdAt,
    })
    .from(channelPosts)
    .innerJoin(users, eq(channelPosts.authorId, users.id))
    .where(eq(channelPosts.channelId, channelId))
    .orderBy(desc(channelPosts.createdAt))
    .limit(50);

  if (rows.length === 0) return [];
  const postIds = rows.map((r) => r.id);
  const rxRows = await db
    .select()
    .from(channelPostReactions)
    .where(inArray(channelPostReactions.postId, postIds));

  return rows.map((r) => {
    const rxs = rxRows.filter((x) => x.postId === r.id);
    const map = new Map<string, { count: number; reactedByMe: boolean }>();
    for (const x of rxs) {
      const cur = map.get(x.emoji) ?? { count: 0, reactedByMe: false };
      cur.count += 1;
      if (x.userId === userId) cur.reactedByMe = true;
      map.set(x.emoji, cur);
    }
    return {
      id: r.id,
      channelId: r.channelId,
      authorName: r.authorName,
      body: r.body,
      hasMedia: Boolean(r.hasMedia),
      mediaMime: r.mediaMime,
      createdAt: r.createdAt.toISOString(),
      reactions: Array.from(map.entries()).map(([emoji, info]) => ({ emoji, ...info })),
    };
  });
}

export async function createChannelPost(params: {
  channelId: number;
  authorId: number;
  body: string;
  mediaData?: string | null;
  mediaMime?: string | null;
}) {
  const [ch] = await db.select().from(channels).where(eq(channels.id, params.channelId)).limit(1);
  if (!ch || ch.createdById !== params.authorId) return null;
  const [post] = await db
    .insert(channelPosts)
    .values({
      channelId: params.channelId,
      authorId: params.authorId,
      body: params.body.trim().slice(0, 1500),
      mediaData: params.mediaData ?? null,
      mediaMime: params.mediaMime ?? null,
    })
    .returning();
  return post;
}

export async function getChannelPostMedia(postId: number) {
  const [row] = await db
    .select({ mediaData: channelPosts.mediaData, mediaMime: channelPosts.mediaMime })
    .from(channelPosts)
    .where(eq(channelPosts.id, postId))
    .limit(1);
  return row?.mediaData ? row : null;
}

export async function toggleChannelPostReaction(postId: number, userId: number, emoji: string) {
  const [existing] = await db
    .select()
    .from(channelPostReactions)
    .where(
      and(
        eq(channelPostReactions.postId, postId),
        eq(channelPostReactions.userId, userId),
        eq(channelPostReactions.emoji, emoji),
      ),
    )
    .limit(1);
  if (existing) {
    await db.delete(channelPostReactions).where(eq(channelPostReactions.id, existing.id));
  } else {
    await db.insert(channelPostReactions).values({ postId, userId, emoji }).onConflictDoNothing();
  }
}

export async function deleteChannelPost(postId: number, userId: number): Promise<boolean> {
  const [deleted] = await db
    .delete(channelPosts)
    .where(and(eq(channelPosts.id, postId), eq(channelPosts.authorId, userId)))
    .returning({ id: channelPosts.id });
  return Boolean(deleted);
}

// ---------- Communities ----------
export async function listCommunities(userId: number): Promise<CommunitySummaryDTO[]> {
  try {
    const rows = await db
      .select()
      .from(communities)
      .leftJoin(
        communityMembers,
        and(eq(communityMembers.communityId, communities.id), eq(communityMembers.userId, userId)),
      )
      .where(sql`${communities.isPrivate} = false OR ${communityMembers.userId} = ${userId}`)
      .orderBy(desc(communities.createdAt))
      .limit(50);

    const list: CommunitySummaryDTO[] = [];
    for (const row of rows) {
      const cm = row.communities;
      const member = row.community_members;
      const [mCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(communityMembers)
        .where(eq(communityMembers.communityId, cm.id));
      const [rCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(rooms)
        .where(eq(rooms.communityId, cm.id));
      const [lastAnn] = await db
        .select({
          id: communityAnnouncements.id,
          body: communityAnnouncements.body,
          authorName: users.displayName,
          createdAt: communityAnnouncements.createdAt,
        })
        .from(communityAnnouncements)
        .innerJoin(users, eq(communityAnnouncements.authorId, users.id))
        .where(eq(communityAnnouncements.communityId, cm.id))
        .orderBy(desc(communityAnnouncements.createdAt))
        .limit(1);

      list.push({
        id: cm.id,
        slug: cm.slug,
        name: cm.name,
        description: cm.description,
        isPrivate: cm.isPrivate,
        inviteCode: member ? cm.inviteCode : null,
        createdById: cm.createdById,
        memberCount: mCount?.count ?? 0,
        linkedRoomCount: rCount?.count ?? 0,
        isMember: Boolean(member),
        myRole: member?.role ?? null,
        createdAt: cm.createdAt.toISOString(),
        lastAnnouncement: lastAnn
          ? {
              id: lastAnn.id,
              body: lastAnn.body,
              authorName: lastAnn.authorName,
              createdAt: lastAnn.createdAt.toISOString(),
            }
          : null,
      });
    }
    return list;
  } catch (error) {
    wrapError('listCommunities', error);
  }
}

export async function createCommunity(params: {
  name: string;
  description: string;
  isPrivate: boolean;
  createdById: number;
}) {
  const slug = `${slugifyRoomName(params.name)}-${crypto.randomBytes(2).toString('hex')}`;
  const [cm] = await db
    .insert(communities)
    .values({
      slug,
      name: params.name.trim().slice(0, 64),
      description: params.description.trim().slice(0, 240),
      isPrivate: params.isPrivate,
      inviteCode: generateInviteCode(),
      createdById: params.createdById,
    })
    .returning();
  await db
    .insert(communityMembers)
    .values({ communityId: cm.id, userId: params.createdById, role: 'owner' })
    .onConflictDoNothing();
  return cm;
}

export async function joinCommunity(communityId: number, userId: number) {
  await db
    .insert(communityMembers)
    .values({ communityId, userId, role: 'member' })
    .onConflictDoNothing();
}

export async function joinCommunityByCode(inviteCode: string, userId: number) {
  const [cm] = await db
    .select()
    .from(communities)
    .where(eq(communities.inviteCode, inviteCode.trim().toUpperCase()))
    .limit(1);
  if (!cm) return null;
  await joinCommunity(cm.id, userId);
  return cm;
}

export async function getCommunityDetail(
  communityId: number,
  userId: number,
): Promise<CommunityDetailDTO | null> {
  const all = await listCommunities(userId);
  const summary = all.find((c) => c.id === communityId);
  if (!summary) return null;

  const linkedRooms = await db
    .select({
      id: rooms.id,
      name: rooms.name,
      description: rooms.description,
      isPrivate: rooms.isPrivate,
    })
    .from(rooms)
    .where(eq(rooms.communityId, communityId));

  const roomsWithCount = [];
  for (const r of linkedRooms) {
    const [cnt] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(roomMembers)
      .where(eq(roomMembers.roomId, r.id));
    roomsWithCount.push({ ...r, memberCount: cnt?.count ?? 0 });
  }

  const anns = await db
    .select({
      id: communityAnnouncements.id,
      body: communityAnnouncements.body,
      authorId: communityAnnouncements.authorId,
      authorName: users.displayName,
      createdAt: communityAnnouncements.createdAt,
    })
    .from(communityAnnouncements)
    .innerJoin(users, eq(communityAnnouncements.authorId, users.id))
    .where(eq(communityAnnouncements.communityId, communityId))
    .orderBy(desc(communityAnnouncements.createdAt))
    .limit(50);

  return {
    ...summary,
    rooms: roomsWithCount,
    announcements: anns.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
  };
}

export async function postCommunityAnnouncement(communityId: number, authorId: number, body: string) {
  const [mem] = await db
    .select()
    .from(communityMembers)
    .where(and(eq(communityMembers.communityId, communityId), eq(communityMembers.userId, authorId)))
    .limit(1);
  if (!mem || (mem.role !== 'owner' && mem.role !== 'admin')) return null;

  const [row] = await db
    .insert(communityAnnouncements)
    .values({ communityId, authorId, body: body.trim().slice(0, 1000) })
    .returning();
  return row;
}

// ---------- Calls History ----------
export async function createCallRecord(params: {
  callerId: number;
  calleeId: number | null;
  roomId?: number | null;
  callType: 'voice' | 'video';
  status?: string;
}) {
  const [row] = await db
    .insert(calls)
    .values({
      callerId: params.callerId,
      calleeId: params.calleeId,
      roomId: params.roomId ?? null,
      callType: params.callType,
      status: params.status ?? 'ringing',
    })
    .returning();
  return row;
}

export async function updateCallRecord(
  callId: number,
  updates: { status?: string; durationSeconds?: number; endedAt?: Date },
) {
  const [row] = await db
    .update(calls)
    .set(updates)
    .where(eq(calls.id, callId))
    .returning();
  return row ?? null;
}

export async function listUserCalls(userId: number): Promise<CallLogDTO[]> {
  const rows = await db
    .select()
    .from(calls)
    .where(sql`${calls.callerId} = ${userId} OR ${calls.calleeId} = ${userId}`)
    .orderBy(desc(calls.startedAt))
    .limit(60);

  const partnerIds = Array.from(
    new Set(
      rows
        .map((r) => (r.callerId === userId ? r.calleeId : r.callerId))
        .filter((id): id is number => Boolean(id)),
    ),
  );
  const partnerMap = new Map<
    number,
    { id: number; uid: string; displayName: string; avatarUrl: string | null; authProvider: string }
  >();
  if (partnerIds.length > 0) {
    const uRows = await db
      .select({
        id: users.id,
        uid: users.uid,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authProvider: users.authProvider,
      })
      .from(users)
      .where(inArray(users.id, partnerIds));
    for (const u of uRows) partnerMap.set(u.id, u);
  }

  return rows.map((r) => {
    const isOutgoing = r.callerId === userId;
    const partnerId = isOutgoing ? r.calleeId : r.callerId;
    return {
      id: r.id,
      callerId: r.callerId,
      calleeId: r.calleeId,
      roomId: r.roomId,
      callType: r.callType,
      status: r.status,
      durationSeconds: r.durationSeconds,
      startedAt: r.startedAt.toISOString(),
      endedAt: r.endedAt ? r.endedAt.toISOString() : null,
      direction: isOutgoing ? 'outgoing' : 'incoming',
      partner: partnerId ? (partnerMap.get(partnerId) ?? null) : null,
    };
  });
}

// ---------- Privacy, Security, Settings, Blocks, Sessions, Storage, AI ----------
export async function getOrCreatePrivacySettings(userId: number): Promise<UserPrivacySettingsDTO> {
  const [existing] = await db
    .select()
    .from(userPrivacySettings)
    .where(eq(userPrivacySettings.userId, userId))
    .limit(1);

  if (existing) {
    return {
      readReceipts: existing.readReceipts,
      lastSeenVisibility: existing.lastSeenVisibility,
      onlineVisibility: existing.onlineVisibility,
      photoVisibility: existing.photoVisibility,
      aboutVisibility: existing.aboutVisibility,
      aiConsent: existing.aiConsent,
      themePreference: existing.themePreference,
      wallpaper: existing.wallpaper,
      fontSize: existing.fontSize,
    };
  }

  const [created] = await db
    .insert(userPrivacySettings)
    .values({ userId })
    .onConflictDoNothing({ target: userPrivacySettings.userId })
    .returning();

  const row =
    created ||
    (
      await db
        .select()
        .from(userPrivacySettings)
        .where(eq(userPrivacySettings.userId, userId))
        .limit(1)
    )[0];

  return {
    readReceipts: row.readReceipts,
    lastSeenVisibility: row.lastSeenVisibility,
    onlineVisibility: row.onlineVisibility,
    photoVisibility: row.photoVisibility,
    aboutVisibility: row.aboutVisibility,
    aiConsent: row.aiConsent,
    themePreference: row.themePreference,
    wallpaper: row.wallpaper,
    fontSize: row.fontSize,
  };
}

export async function updatePrivacySettings(
  userId: number,
  updates: Partial<UserPrivacySettingsDTO>,
): Promise<UserPrivacySettingsDTO> {
  await getOrCreatePrivacySettings(userId);
  await db
    .update(userPrivacySettings)
    .set({ ...updates, updatedAt: new Date() })
    .where(eq(userPrivacySettings.userId, userId));
  return getOrCreatePrivacySettings(userId);
}

export async function updateUserProfileFields(
  userId: number,
  fields: Partial<{ displayName: string; username: string | null; about: string }>,
) {
  const [updated] = await db
    .update(users)
    .set(fields)
    .where(eq(users.id, userId))
    .returning();
  return updated ?? null;
}

export async function setUserPin(userId: number, kind: 'twoFactor' | 'chatLock', pin: string | null) {
  const payload = pin ? hashPin(pin) : null;
  if (kind === 'twoFactor') {
    await db
      .update(users)
      .set({
        twoFactorPinHash: payload?.hash ?? null,
        twoFactorPinSalt: payload?.salt ?? null,
      })
      .where(eq(users.id, userId));
  } else {
    await db
      .update(users)
      .set({
        chatLockPinHash: payload?.hash ?? null,
        chatLockPinSalt: payload?.salt ?? null,
      })
      .where(eq(users.id, userId));
  }
}

export async function listBlockedUsers(userId: number) {
  return db
    .select({
      id: users.id,
      uid: users.uid,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      authProvider: users.authProvider,
      blockedAt: blockedUsers.createdAt,
    })
    .from(blockedUsers)
    .innerJoin(users, eq(blockedUsers.blockedId, users.id))
    .where(eq(blockedUsers.blockerId, userId))
    .orderBy(desc(blockedUsers.createdAt));
}

export async function blockUser(blockerId: number, blockedId: number) {
  if (blockerId === blockedId) return;
  await db.insert(blockedUsers).values({ blockerId, blockedId }).onConflictDoNothing();
}

export async function unblockUser(blockerId: number, blockedId: number) {
  await db
    .delete(blockedUsers)
    .where(and(eq(blockedUsers.blockerId, blockerId), eq(blockedUsers.blockedId, blockedId)));
}

export async function recordUserSession(params: {
  userId: number;
  sessionId: string;
  userAgent: string;
  deviceLabel?: string;
}) {
  const label = params.deviceLabel || detectDeviceLabel(params.userAgent);
  await db
    .insert(userSessions)
    .values({
      userId: params.userId,
      sessionId: params.sessionId,
      deviceLabel: label,
      userAgent: params.userAgent.slice(0, 240),
      lastActiveAt: new Date(),
    })
    .onConflictDoUpdate({
      target: userSessions.sessionId,
      set: { lastActiveAt: new Date() },
    });
}

function detectDeviceLabel(ua: string): string {
  const lower = ua.toLowerCase();
  const browser = lower.includes('edg')
    ? 'Edge'
    : lower.includes('chrome')
      ? 'Chrome'
      : lower.includes('firefox')
        ? 'Firefox'
        : lower.includes('safari')
          ? 'Safari'
          : 'Browser Web';
  const os = lower.includes('android')
    ? 'Android'
    : lower.includes('iphone') || lower.includes('ipad')
      ? 'iOS'
      : lower.includes('windows')
        ? 'Windows'
        : lower.includes('mac os')
          ? 'macOS'
          : 'Linux';
  return `${browser} · ${os}`;
}

export async function listUserSessions(userId: number, currentSessionId: string): Promise<UserSessionDTO[]> {
  const rows = await db
    .select()
    .from(userSessions)
    .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
    .orderBy(desc(userSessions.lastActiveAt))
    .limit(20);

  return rows.map((r) => ({
    id: r.id,
    sessionId: r.sessionId,
    deviceLabel: r.deviceLabel,
    userAgent: r.userAgent,
    lastActiveAt: r.lastActiveAt.toISOString(),
    revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    isCurrent: r.sessionId === currentSessionId,
  }));
}

export async function revokeUserSession(userId: number, targetSessionId: string): Promise<boolean> {
  const [row] = await db
    .update(userSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(userSessions.userId, userId), eq(userSessions.sessionId, targetSessionId)))
    .returning({ id: userSessions.id });
  return Boolean(row);
}

export async function isSessionRevoked(sessionId: string): Promise<boolean> {
  const [row] = await db
    .select({ revokedAt: userSessions.revokedAt })
    .from(userSessions)
    .where(eq(userSessions.sessionId, sessionId))
    .limit(1);
  return Boolean(row?.revokedAt);
}

export async function getStorageStats(userId: number): Promise<StorageStatsDTO> {
  const [msgStats] = await db
    .select({
      messageCount: sql<number>`count(*)::int`,
      attachmentCount: sql<number>`count(*) FILTER (WHERE ${messages.attachmentName} IS NOT NULL)::int`,
      totalAttachmentBytes: sql<number>`COALESCE(sum(${messages.attachmentSize}), 0)::int`,
    })
    .from(messages)
    .where(and(eq(messages.userId, userId), isNull(messages.deletedAt)));

  const [roomStats] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(roomMembers)
    .where(eq(roomMembers.userId, userId));

  const [starStats] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(messageStars)
    .where(eq(messageStars.userId, userId));

  const [statusStats] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(statusUpdates)
    .where(eq(statusUpdates.userId, userId));

  const [callStats] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(calls)
    .where(sql`${calls.callerId} = ${userId} OR ${calls.calleeId} = ${userId}`);

  return {
    messageCount: msgStats?.messageCount ?? 0,
    attachmentCount: msgStats?.attachmentCount ?? 0,
    totalAttachmentBytes: msgStats?.totalAttachmentBytes ?? 0,
    roomCount: roomStats?.count ?? 0,
    starredCount: starStats?.count ?? 0,
    statusCount: statusStats?.count ?? 0,
    callCount: callStats?.count ?? 0,
  };
}

export async function deleteUserAccountData(userId: number): Promise<boolean> {
  const [deleted] = await db.delete(users).where(eq(users.id, userId)).returning({ id: users.id });
  return Boolean(deleted);
}

// ---------- AI Conversations ----------
export async function listAiMessages(userId: number): Promise<AiMessageDTO[]> {
  const rows = await db
    .select()
    .from(aiConversations)
    .where(eq(aiConversations.userId, userId))
    .orderBy(aiConversations.createdAt, aiConversations.id)
    .limit(60);

  return rows.map((r) => ({
    id: r.id,
    role: r.role === 'assistant' ? 'assistant' : 'user',
    content: r.content,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function appendAiMessage(
  userId: number,
  role: 'user' | 'assistant',
  content: string,
): Promise<AiMessageDTO> {
  const [row] = await db
    .insert(aiConversations)
    .values({ userId, role, content: content.slice(0, 6000) })
    .returning();
  return {
    id: row.id,
    role: row.role === 'assistant' ? 'assistant' : 'user',
    content: row.content,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function clearAiMessages(userId: number): Promise<void> {
  await db.delete(aiConversations).where(eq(aiConversations.userId, userId));
}

// ---------- Global Search ----------
export async function runGlobalSearch(userId: number, query: string): Promise<GlobalSearchResultsDTO> {
  const clean = query.trim();
  if (!clean) return { rooms: [], messages: [], channels: [], communities: [] };
  const pattern = `%${clean}%`;

  const roomRows = await db
    .select({
      id: rooms.id,
      name: rooms.name,
      description: rooms.description,
      isDirect: rooms.isDirect,
    })
    .from(rooms)
    .leftJoin(roomMembers, and(eq(roomMembers.roomId, rooms.id), eq(roomMembers.userId, userId)))
    .where(
      and(
        sql`((${rooms.isPrivate} = false AND ${rooms.isDirect} = false) OR ${roomMembers.userId} = ${userId})`,
        sql`(${rooms.name} ILIKE ${pattern} OR ${rooms.description} ILIKE ${pattern})`,
      ),
    )
    .limit(15);

  const msgRows = await db
    .select({
      id: messages.id,
      roomId: messages.roomId,
      roomName: rooms.name,
      senderName: users.displayName,
      body: messages.body,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .innerJoin(rooms, eq(messages.roomId, rooms.id))
    .innerJoin(roomMembers, and(eq(roomMembers.roomId, rooms.id), eq(roomMembers.userId, userId)))
    .innerJoin(users, eq(messages.userId, users.id))
    .where(and(isNull(messages.deletedAt), sql`${messages.body} ILIKE ${pattern}`))
    .orderBy(desc(messages.createdAt))
    .limit(20);

  const chRows = await listChannels(userId, clean);
  const allCm = await listCommunities(userId);
  const cmRows = allCm.filter(
    (c) =>
      c.name.toLowerCase().includes(clean.toLowerCase()) ||
      c.description.toLowerCase().includes(clean.toLowerCase()),
  );

  return {
    rooms: roomRows,
    messages: msgRows.map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
    channels: chRows.slice(0, 10).map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      isFollowing: c.isFollowing,
    })),
    communities: cmRows.slice(0, 10).map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      isMember: c.isMember,
    })),
  };
}
