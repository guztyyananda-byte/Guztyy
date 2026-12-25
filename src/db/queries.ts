import crypto from 'node:crypto';
import { and, desc, eq, gt, ilike, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  groupEvents,
  messageHiddenFor,
  messageReactions,
  messageStars,
  messages,
  phoneOtps,
  polls,
  roomMembers,
  rooms,
  users,
  type UserRow,
} from './schema.ts';
import {
  buildDmKey,
  isAudioMime,
  isImageMime,
  isVideoMime,
  type AttachmentMeta,
  type ChatMessage,
  type ReactionSummary,
  type ReplyPreview,
} from '../utils/chatLogic.ts';
import { hydrateEventsMap, hydratePollsMap } from './queriesSocial.ts';

export const DEFAULT_ROOMS: Array<{
  slug: string;
  name: string;
  description: string;
  isPrivate: boolean;
}> = [];

export const DEFAULT_ROOM_SLUGS = new Set<string>();

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error (${context}):`, error);
  throw new Error('Gagal memproses data di server. Silakan coba lagi sebentar.', {
    cause: error,
  });
}

export function generateInviteCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

export async function upsertUser(params: {
  uid: string;
  email?: string | null;
  phoneNumber?: string | null;
  displayName: string;
  avatarUrl?: string | null;
  authProvider: 'google' | 'phone';
}): Promise<UserRow> {
  try {
    const cleanName = params.displayName.trim().slice(0, 80) || 'Pengguna';
    const [row] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email ?? null,
        phoneNumber: params.phoneNumber ?? null,
        displayName: cleanName,
        avatarUrl: params.avatarUrl ?? null,
        authProvider: params.authProvider,
        lastSeenAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          ...(params.email ? { email: params.email } : {}),
          ...(params.phoneNumber ? { phoneNumber: params.phoneNumber } : {}),
          ...(params.avatarUrl ? { avatarUrl: params.avatarUrl } : {}),
          lastSeenAt: new Date(),
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('upsertUser', error);
  }
}

export async function getUserById(userId: number): Promise<UserRow | null> {
  try {
    const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return row ?? null;
  } catch (error) {
    wrapDbError('getUserById', error);
  }
}

export async function listOtherUsers(excludeUserId: number) {
  try {
    return await db
      .select({
        id: users.id,
        uid: users.uid,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authProvider: users.authProvider,
      })
      .from(users)
      .where(ne(users.id, excludeUserId))
      .orderBy(users.displayName)
      .limit(100);
  } catch (error) {
    wrapDbError('listOtherUsers', error);
  }
}

export async function updateUserDisplayName(uid: string, displayName: string): Promise<UserRow | null> {
  try {
    const cleanName = displayName.trim().slice(0, 80);
    if (!cleanName) return null;
    const [row] = await db
      .update(users)
      .set({ displayName: cleanName, lastSeenAt: new Date() })
      .where(eq(users.uid, uid))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('updateUserDisplayName', error);
  }
}

export async function ensureDefaultRooms(): Promise<void> {
  // Default rooms removed per user request.
}

export interface RoomSummaryDTO {
  id: number;
  slug: string;
  name: string;
  description: string;
  isPrivate: boolean;
  isDirect: boolean;
  isSelfChat: boolean;
  adminOnly: boolean;
  disappearingSeconds: number | null;
  communityId: number | null;
  createdById: number | null;
  inviteCode: string | null;
  dmPartner: {
    id: number;
    uid: string;
    displayName: string;
    avatarUrl: string | null;
    authProvider: string;
  } | null;
  memberCount: number;
  unreadCount: number;
  myRole: string;
  isArchived: boolean;
  isMuted: boolean;
  isPinned: boolean;
  isFavorite: boolean;
  isLocked: boolean;
  lastMessage: {
    id: number;
    body: string;
    senderName: string;
    senderId: number;
    createdAt: string;
    hasAttachment: boolean;
    messageType: string;
  } | null;
  updatedAt: string;
}

export async function listRoomsForUser(userId: number): Promise<RoomSummaryDTO[]> {
  try {
    await ensureDefaultRooms();

    const rows = await db
      .select({
        id: rooms.id,
        slug: rooms.slug,
        name: rooms.name,
        description: rooms.description,
        isPrivate: rooms.isPrivate,
        isDirect: rooms.isDirect,
        isSelfChat: rooms.isSelfChat,
        adminOnly: rooms.adminOnly,
        disappearingSeconds: rooms.disappearingSeconds,
        communityId: rooms.communityId,
        createdById: rooms.createdById,
        inviteCode: rooms.inviteCode,
        updatedAt: rooms.updatedAt,
        memberId: roomMembers.id,
        myRole: roomMembers.role,
        isArchived: roomMembers.isArchived,
        isMuted: roomMembers.isMuted,
        isPinned: roomMembers.isPinned,
        isFavorite: roomMembers.isFavorite,
        isLocked: roomMembers.isLocked,
        lastReadAt: roomMembers.lastReadAt,
      })
      .from(rooms)
      .leftJoin(
        roomMembers,
        and(eq(roomMembers.roomId, rooms.id), eq(roomMembers.userId, userId)),
      )
      .where(sql`(${rooms.isPrivate} = false AND ${rooms.isDirect} = false AND ${rooms.isSelfChat} = false) OR ${roomMembers.userId} = ${userId}`)
      .orderBy(desc(roomMembers.isPinned), desc(rooms.updatedAt), rooms.id);

    const summaries: RoomSummaryDTO[] = [];

    for (const room of rows) {
      if (!room.memberId && !room.isPrivate && !room.isDirect) {
        await db
          .insert(roomMembers)
          .values({
            roomId: room.id,
            userId,
            role: 'member',
            lastReadAt: new Date(0),
          })
          .onConflictDoNothing();
      }

      const [memberCountRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(roomMembers)
        .where(eq(roomMembers.roomId, room.id));

      let dmPartner: RoomSummaryDTO['dmPartner'] = null;
      let displayRoomName = room.name;
      if (room.isDirect) {
        const [partner] = await db
          .select({
            id: users.id,
            uid: users.uid,
            displayName: users.displayName,
            avatarUrl: users.avatarUrl,
            authProvider: users.authProvider,
          })
          .from(roomMembers)
          .innerJoin(users, eq(roomMembers.userId, users.id))
          .where(and(eq(roomMembers.roomId, room.id), ne(users.id, userId)))
          .limit(1);
        if (partner) {
          dmPartner = partner;
          displayRoomName = partner.displayName;
        }
      }

      const [lastMsgRow] = await db
        .select({
          id: messages.id,
          body: messages.body,
          messageType: messages.messageType,
          isViewOnce: messages.isViewOnce,
          attachmentName: messages.attachmentName,
          createdAt: messages.createdAt,
          senderId: users.id,
          senderName: users.displayName,
        })
        .from(messages)
        .innerJoin(users, eq(messages.userId, users.id))
        .where(
          and(
            eq(messages.roomId, room.id),
            isNull(messages.deletedAt),
            sql`(${messages.expiresAt} IS NULL OR ${messages.expiresAt} > NOW())`,
          ),
        )
        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(1);

      let unreadCount = 0;
      if (room.lastReadAt) {
        const [unreadRow] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(messages)
          .where(
            and(
              eq(messages.roomId, room.id),
              isNull(messages.deletedAt),
              sql`(${messages.expiresAt} IS NULL OR ${messages.expiresAt} > NOW())`,
              gt(messages.createdAt, room.lastReadAt),
              sql`${messages.userId} <> ${userId}`,
            ),
          );
        unreadCount = unreadRow?.count ?? 0;
      }

      summaries.push({
        id: room.id,
        slug: room.slug,
        name: displayRoomName,
        description: room.isDirect ? 'Obrolan pribadi 1 lawan 1' : room.description,
        isPrivate: room.isPrivate,
        isDirect: room.isDirect,
        isSelfChat: room.isSelfChat,
        adminOnly: room.adminOnly,
        disappearingSeconds: room.disappearingSeconds ?? null,
        communityId: room.communityId ?? null,
        createdById: room.createdById,
        inviteCode: room.isDirect || room.isSelfChat ? null : room.inviteCode,
        dmPartner,
        memberCount: memberCountRow?.count ?? 1,
        unreadCount,
        myRole: room.myRole ?? 'member',
        isArchived: Boolean(room.isArchived),
        isMuted: Boolean(room.isMuted),
        isPinned: Boolean(room.isPinned),
        isFavorite: Boolean(room.isFavorite),
        isLocked: Boolean(room.isLocked),
        lastMessage: lastMsgRow
          ? {
              id: lastMsgRow.id,
              body: lastMsgRow.isViewOnce
                ? '🔒 Pesan sekali lihat'
                : lastMsgRow.body || (lastMsgRow.attachmentName ? `Lampiran: ${lastMsgRow.attachmentName}` : ''),
              senderName: lastMsgRow.senderName,
              senderId: lastMsgRow.senderId,
              createdAt: lastMsgRow.createdAt.toISOString(),
              hasAttachment: Boolean(lastMsgRow.attachmentName),
              messageType: lastMsgRow.messageType,
            }
          : null,
        updatedAt: room.updatedAt.toISOString(),
      });
    }

    return summaries;
  } catch (error) {
    wrapDbError('listRoomsForUser', error);
  }
}

export async function getRoomById(roomId: number) {
  try {
    const [row] = await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1);
    return row ?? null;
  } catch (error) {
    wrapDbError('getRoomById', error);
  }
}

export async function isUserInRoom(roomId: number, userId: number): Promise<boolean> {
  try {
    const [row] = await db
      .select({ id: roomMembers.id })
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, userId)))
      .limit(1);
    return Boolean(row);
  } catch (error) {
    wrapDbError('isUserInRoom', error);
  }
}

export async function joinRoomMember(roomId: number, userId: number, role = 'member') {
  try {
    await db
      .insert(roomMembers)
      .values({ roomId, userId, role, lastReadAt: new Date() })
      .onConflictDoNothing();
  } catch (error) {
    wrapDbError('joinRoomMember', error);
  }
}

export async function markRoomRead(roomId: number, userId: number): Promise<Date> {
  try {
    const now = new Date();
    await db
      .insert(roomMembers)
      .values({ roomId, userId, role: 'member', lastReadAt: now })
      .onConflictDoUpdate({
        target: [roomMembers.roomId, roomMembers.userId],
        set: { lastReadAt: now },
      });
    return now;
  } catch (error) {
    wrapDbError('markRoomRead', error);
  }
}

export async function createRoom(params: {
  slug: string;
  name: string;
  description: string;
  isPrivate: boolean;
  createdById: number;
}) {
  try {
    const uniqueSlug = `${params.slug}-${crypto.randomBytes(2).toString('hex')}`;
    const [room] = await db
      .insert(rooms)
      .values({
        slug: params.slug.length >= 2 ? params.slug : uniqueSlug,
        name: params.name.trim().slice(0, 64),
        description: params.description.trim().slice(0, 220),
        isPrivate: params.isPrivate,
        isDirect: false,
        inviteCode: generateInviteCode(),
        createdById: params.createdById,
      })
      .returning()
      .catch(async () => {
        const [retryRoom] = await db
          .insert(rooms)
          .values({
            slug: uniqueSlug,
            name: params.name.trim().slice(0, 64),
            description: params.description.trim().slice(0, 220),
            isPrivate: params.isPrivate,
            isDirect: false,
            inviteCode: generateInviteCode(),
            createdById: params.createdById,
          })
          .returning();
        return [retryRoom];
      });

    await joinRoomMember(room.id, params.createdById, 'owner');
    return room;
  } catch (error) {
    wrapDbError('createRoom', error);
  }
}

export async function updateRoomMeta(params: {
  roomId: number;
  name: string;
  description: string;
  isPrivate: boolean;
}) {
  try {
    const [updated] = await db
      .update(rooms)
      .set({
        name: params.name.trim().slice(0, 64),
        description: params.description.trim().slice(0, 220),
        isPrivate: params.isPrivate,
      })
      .where(eq(rooms.id, params.roomId))
      .returning();
    return updated ?? null;
  } catch (error) {
    wrapDbError('updateRoomMeta', error);
  }
}

export async function resetRoomInviteCode(roomId: number): Promise<string | null> {
  try {
    const nextCode = generateInviteCode();
    const [updated] = await db
      .update(rooms)
      .set({ inviteCode: nextCode })
      .where(eq(rooms.id, roomId))
      .returning({ inviteCode: rooms.inviteCode });
    return updated?.inviteCode ?? null;
  } catch (error) {
    wrapDbError('resetRoomInviteCode', error);
  }
}

export async function deleteRoomById(roomId: number): Promise<boolean> {
  try {
    const [deleted] = await db
      .delete(rooms)
      .where(eq(rooms.id, roomId))
      .returning({ id: rooms.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteRoomById', error);
  }
}

export async function getOrCreateDirectRoom(userId: number, targetUserId: number) {
  try {
    const dmKey = buildDmKey(userId, targetUserId);
    const slug = `dm-${dmKey}`;

    const [existing] = await db
      .select()
      .from(rooms)
      .where(eq(rooms.slug, slug))
      .limit(1);

    if (existing) {
      await joinRoomMember(existing.id, userId, 'member');
      await joinRoomMember(existing.id, targetUserId, 'member');
      return existing;
    }

    const [target] = await db
      .select({ displayName: users.displayName })
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    const [created] = await db
      .insert(rooms)
      .values({
        slug,
        dmKey,
        name: target?.displayName || 'Obrolan Pribadi',
        description: 'Obrolan pribadi 1 lawan 1',
        isPrivate: true,
        isDirect: true,
        inviteCode: null,
        createdById: userId,
      })
      .onConflictDoNothing({ target: rooms.slug })
      .returning();

    const room =
      created ||
      (await db.select().from(rooms).where(eq(rooms.slug, slug)).limit(1))[0];

    await joinRoomMember(room.id, userId, 'member');
    await joinRoomMember(room.id, targetUserId, 'member');
    return room;
  } catch (error) {
    wrapDbError('getOrCreateDirectRoom', error);
  }
}

export async function joinRoomByInviteCode(inviteCode: string, userId: number) {
  try {
    const normalized = inviteCode.trim().toUpperCase();
    const [room] = await db
      .select()
      .from(rooms)
      .where(and(eq(rooms.inviteCode, normalized), eq(rooms.isDirect, false)))
      .limit(1);
    if (!room) return null;
    await joinRoomMember(room.id, userId, 'member');
    return room;
  } catch (error) {
    wrapDbError('joinRoomByInviteCode', error);
  }
}

export interface RoomMemberInfo {
  id: number;
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  authProvider: string;
  role: string;
  lastReadAt: string;
  lastSeenAt: string;
}

export async function getRoomMembers(roomId: number): Promise<RoomMemberInfo[]> {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        authProvider: users.authProvider,
        role: roomMembers.role,
        lastReadAt: roomMembers.lastReadAt,
        lastSeenAt: users.lastSeenAt,
      })
      .from(roomMembers)
      .innerJoin(users, eq(roomMembers.userId, users.id))
      .where(eq(roomMembers.roomId, roomId))
      .orderBy(users.displayName);

    return rows.map((r) => ({
      ...r,
      lastReadAt: r.lastReadAt.toISOString(),
      lastSeenAt: r.lastSeenAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('getRoomMembers', error);
  }
}

export async function getRoomMemberIds(roomId: number): Promise<number[]> {
  try {
    const rows = await db
      .select({ userId: roomMembers.userId })
      .from(roomMembers)
      .where(eq(roomMembers.roomId, roomId));
    return rows.map((r) => r.userId);
  } catch (error) {
    wrapDbError('getRoomMemberIds', error);
  }
}

async function hydrateMessages(
  rows: Array<{
    id: number;
    roomId: number;
    body: string;
    messageType: string;
    forwardedFromName: string | null;
    replyToId: number | null;
    clientTempId: string | null;
    editedAt: Date | null;
    expiresAt: Date | null;
    isPinned: boolean;
    isViewOnce: boolean;
    viewOnceOpenedAt: Date | null;
    attachmentName: string | null;
    attachmentMime: string | null;
    attachmentSize: number | null;
    createdAt: Date;
    senderId: number;
    senderUid: string;
    senderName: string;
    senderAvatar: string | null;
    senderProvider: string;
  }>,
  viewerUserId?: number,
): Promise<ChatMessage[]> {
  if (rows.length === 0) return [];

  const msgIds = rows.map((r) => r.id);
  const replyIds = Array.from(
    new Set(rows.map((r) => r.replyToId).filter((id): id is number => Boolean(id))),
  );

  // Batch-load reactions
  const reactionRows = await db
    .select({
      messageId: messageReactions.messageId,
      emoji: messageReactions.emoji,
      userId: messageReactions.userId,
    })
    .from(messageReactions)
    .where(inArray(messageReactions.messageId, msgIds));

  const reactionMap = new Map<number, ReactionSummary[]>();
  for (const rx of reactionRows) {
    let list = reactionMap.get(rx.messageId);
    if (!list) {
      list = [];
      reactionMap.set(rx.messageId, list);
    }
    const existing = list.find((item) => item.emoji === rx.emoji);
    if (existing) {
      existing.userIds.push(rx.userId);
      existing.count = existing.userIds.length;
    } else {
      list.push({ emoji: rx.emoji, count: 1, userIds: [rx.userId] });
    }
  }

  // Batch-load stars for viewer
  const starredSet = new Set<number>();
  if (viewerUserId) {
    const starRows = await db
      .select({ messageId: messageStars.messageId })
      .from(messageStars)
      .where(and(eq(messageStars.userId, viewerUserId), inArray(messageStars.messageId, msgIds)));
    for (const s of starRows) starredSet.add(s.messageId);
  }

  // Batch-load polls & events
  const pollMsgIds = rows.filter((r) => r.messageType === 'poll').map((r) => r.id);
  const pollMap = new Map<number, Awaited<ReturnType<typeof hydratePollsMap>> extends Map<number, infer V> ? V : never>();
  if (pollMsgIds.length > 0) {
    const pRows = await db
      .select({ id: polls.id, messageId: polls.messageId })
      .from(polls)
      .where(inArray(polls.messageId, pollMsgIds));
    const idMap = new Map(pRows.map((p) => [p.messageId, p.id]));
    const hydratedPolls = await hydratePollsMap(idMap, viewerUserId ?? -1);
    for (const [k, v] of hydratedPolls.entries()) pollMap.set(k, v);
  }

  const eventMsgIds = rows.filter((r) => r.messageType === 'event').map((r) => r.id);
  const eventMap = new Map<number, Awaited<ReturnType<typeof hydrateEventsMap>> extends Map<number, infer V> ? V : never>();
  if (eventMsgIds.length > 0) {
    const eRows = await db
      .select({ id: groupEvents.id, messageId: groupEvents.messageId })
      .from(groupEvents)
      .where(inArray(groupEvents.messageId, eventMsgIds));
    const idMap = new Map(eRows.map((e) => [e.messageId, e.id]));
    const hydratedEvents = await hydrateEventsMap(idMap, viewerUserId ?? -1);
    for (const [k, v] of hydratedEvents.entries()) eventMap.set(k, v);
  }

  // Batch-load reply previews
  const replyMap = new Map<number, ReplyPreview>();
  if (replyIds.length > 0) {
    const replyRows = await db
      .select({
        id: messages.id,
        body: messages.body,
        attachmentName: messages.attachmentName,
        deletedAt: messages.deletedAt,
        isViewOnce: messages.isViewOnce,
        senderName: users.displayName,
      })
      .from(messages)
      .innerJoin(users, eq(messages.userId, users.id))
      .where(inArray(messages.id, replyIds));
    for (const rp of replyRows) {
      replyMap.set(rp.id, {
        id: rp.id,
        body: rp.deletedAt
          ? 'Pesan ini telah dihapus'
          : rp.isViewOnce
            ? 'Pesan sekali lihat'
            : rp.body,
        senderName: rp.senderName,
        hasAttachment: Boolean(rp.attachmentName) && !rp.deletedAt && !rp.isViewOnce,
      });
    }
  }

  return rows.map((r) => {
    const attachment: AttachmentMeta | null =
      !r.isViewOnce && r.attachmentName && r.attachmentMime
        ? {
            messageId: r.id,
            name: r.attachmentName,
            mime: r.attachmentMime,
            size: r.attachmentSize ?? 0,
            isImage: isImageMime(r.attachmentMime),
            isAudio: isAudioMime(r.attachmentMime),
            isVideo: isVideoMime(r.attachmentMime),
          }
        : null;

    return {
      id: r.id,
      roomId: r.roomId,
      body: r.isViewOnce ? '' : r.body,
      messageType: r.messageType,
      forwardedFromName: r.forwardedFromName,
      clientTempId: r.clientTempId,
      createdAt: r.createdAt.toISOString(),
      editedAt: r.editedAt ? r.editedAt.toISOString() : null,
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
      isPinned: r.isPinned,
      isStarred: starredSet.has(r.id),
      isViewOnce: r.isViewOnce,
      viewOnceOpenedAt: r.viewOnceOpenedAt ? r.viewOnceOpenedAt.toISOString() : null,
      replyTo: r.replyToId ? (replyMap.get(r.replyToId) ?? null) : null,
      attachment,
      reactions: reactionMap.get(r.id) ?? [],
      poll: pollMap.get(r.id) ?? null,
      event: eventMap.get(r.id) ?? null,
      sender: {
        id: r.senderId,
        uid: r.senderUid,
        displayName: r.senderName,
        avatarUrl: r.senderAvatar,
        authProvider: r.senderProvider,
      },
    };
  });
}

const MESSAGE_SELECT_FIELDS = {
  id: messages.id,
  roomId: messages.roomId,
  body: messages.body,
  messageType: messages.messageType,
  forwardedFromName: messages.forwardedFromName,
  replyToId: messages.replyToId,
  clientTempId: messages.clientTempId,
  editedAt: messages.editedAt,
  expiresAt: messages.expiresAt,
  isPinned: messages.isPinned,
  isViewOnce: messages.isViewOnce,
  viewOnceOpenedAt: messages.viewOnceOpenedAt,
  attachmentName: messages.attachmentName,
  attachmentMime: messages.attachmentMime,
  attachmentSize: messages.attachmentSize,
  createdAt: messages.createdAt,
  senderId: users.id,
  senderUid: users.uid,
  senderName: users.displayName,
  senderAvatar: users.avatarUrl,
  senderProvider: users.authProvider,
};

export async function getMessageByIdHydrated(
  messageId: number,
  viewerUserId?: number,
): Promise<ChatMessage | null> {
  const [row] = await db
    .select(MESSAGE_SELECT_FIELDS)
    .from(messages)
    .innerJoin(users, eq(messages.userId, users.id))
    .where(and(eq(messages.id, messageId), isNull(messages.deletedAt)))
    .limit(1);
  if (!row) return null;
  const [hydrated] = await hydrateMessages([row], viewerUserId);
  return hydrated ?? null;
}

export async function getRoomMessages(
  roomId: number,
  limit = 120,
  viewerUserId?: number,
): Promise<ChatMessage[]> {
  try {
    const rows = await db
      .select(MESSAGE_SELECT_FIELDS)
      .from(messages)
      .innerJoin(users, eq(messages.userId, users.id))
      .where(
        and(
          eq(messages.roomId, roomId),
          isNull(messages.deletedAt),
          sql`(${messages.expiresAt} IS NULL OR ${messages.expiresAt} > NOW())`,
          viewerUserId
            ? sql`NOT EXISTS (SELECT 1 FROM ${messageHiddenFor} WHERE ${messageHiddenFor.messageId} = ${messages.id} AND ${messageHiddenFor.userId} = ${viewerUserId})`
            : sql`TRUE`,
        ),
      )
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(Math.min(Math.max(limit, 1), 200));

    return hydrateMessages(rows.reverse(), viewerUserId);
  } catch (error) {
    wrapDbError('getRoomMessages', error);
  }
}

export async function getPinnedMessages(roomId: number, viewerUserId?: number): Promise<ChatMessage[]> {
  try {
    const rows = await db
      .select(MESSAGE_SELECT_FIELDS)
      .from(messages)
      .innerJoin(users, eq(messages.userId, users.id))
      .where(
        and(
          eq(messages.roomId, roomId),
          eq(messages.isPinned, true),
          isNull(messages.deletedAt),
          sql`(${messages.expiresAt} IS NULL OR ${messages.expiresAt} > NOW())`,
        ),
      )
      .orderBy(desc(messages.createdAt))
      .limit(20);
    return hydrateMessages(rows, viewerUserId);
  } catch (error) {
    wrapDbError('getPinnedMessages', error);
  }
}

export async function searchRoomMessages(
  roomId: number,
  query: string,
  viewerUserId?: number,
  dateFilter?: string,
): Promise<ChatMessage[]> {
  try {
    const clean = query.trim();
    if (!clean && !dateFilter) return [];
    const pattern = `%${clean}%`;
    const rows = await db
      .select(MESSAGE_SELECT_FIELDS)
      .from(messages)
      .innerJoin(users, eq(messages.userId, users.id))
      .where(
        and(
          eq(messages.roomId, roomId),
          isNull(messages.deletedAt),
          sql`(${messages.expiresAt} IS NULL OR ${messages.expiresAt} > NOW())`,
          clean
            ? sql`(${messages.body} ILIKE ${pattern} OR COALESCE(${messages.attachmentName}, '') ILIKE ${pattern})`
            : sql`TRUE`,
          dateFilter ? sql`DATE(${messages.createdAt}) = ${dateFilter}::date` : sql`TRUE`,
        ),
      )
      .orderBy(desc(messages.createdAt))
      .limit(50);
    return hydrateMessages(rows, viewerUserId);
  } catch (error) {
    wrapDbError('searchRoomMessages', error);
  }
}

export async function getMessageAttachment(messageId: number) {
  try {
    const [row] = await db
      .select({
        id: messages.id,
        roomId: messages.roomId,
        attachmentName: messages.attachmentName,
        attachmentMime: messages.attachmentMime,
        attachmentSize: messages.attachmentSize,
        attachmentData: messages.attachmentData,
        deletedAt: messages.deletedAt,
      })
      .from(messages)
      .where(eq(messages.id, messageId))
      .limit(1);
    return row ?? null;
  } catch (error) {
    wrapDbError('getMessageAttachment', error);
  }
}

export async function getMessageReactionsSummary(messageId: number): Promise<ReactionSummary[]> {
  try {
    const rows = await db
      .select({
        emoji: messageReactions.emoji,
        userId: messageReactions.userId,
      })
      .from(messageReactions)
      .where(eq(messageReactions.messageId, messageId));
    const list: ReactionSummary[] = [];
    for (const r of rows) {
      const existing = list.find((item) => item.emoji === r.emoji);
      if (existing) {
        existing.userIds.push(r.userId);
        existing.count = existing.userIds.length;
      } else {
        list.push({ emoji: r.emoji, count: 1, userIds: [r.userId] });
      }
    }
    return list;
  } catch (error) {
    wrapDbError('getMessageReactionsSummary', error);
  }
}

export async function insertMessage(params: {
  roomId: number;
  userId: number;
  body: string;
  messageType?: string;
  forwardedFromName?: string | null;
  replyToId?: number | null;
  clientTempId?: string | null;
  isViewOnce?: boolean;
  attachment?: {
    name: string;
    mime: string;
    size: number;
    data: string;
  } | null;
}): Promise<ChatMessage> {
  try {
    let validReplyId: number | null = null;
    if (params.replyToId && Number.isInteger(params.replyToId) && params.replyToId > 0) {
      const [parent] = await db
        .select({ id: messages.id })
        .from(messages)
        .where(and(eq(messages.id, params.replyToId), eq(messages.roomId, params.roomId)))
        .limit(1);
      if (parent) validReplyId = parent.id;
    }

    // Apply room's disappearing messages timer if active
    const [roomRow] = await db
      .select({ disappearingSeconds: rooms.disappearingSeconds })
      .from(rooms)
      .where(eq(rooms.id, params.roomId))
      .limit(1);
    const expiresAt =
      roomRow?.disappearingSeconds && roomRow.disappearingSeconds > 0
        ? new Date(Date.now() + roomRow.disappearingSeconds * 1000)
        : null;

    const [inserted] = await db
      .insert(messages)
      .values({
        roomId: params.roomId,
        userId: params.userId,
        body: params.body,
        messageType: params.messageType ?? 'text',
        forwardedFromName: params.forwardedFromName ?? null,
        replyToId: validReplyId,
        clientTempId: params.clientTempId ?? null,
        expiresAt,
        isViewOnce: Boolean(params.isViewOnce),
        attachmentName: params.attachment?.name ?? null,
        attachmentMime: params.attachment?.mime ?? null,
        attachmentSize: params.attachment?.size ?? null,
        attachmentData: params.attachment?.data ?? null,
      })
      .returning();

    await db
      .update(rooms)
      .set({ updatedAt: new Date() })
      .where(eq(rooms.id, params.roomId));

    const [row] = await db
      .select(MESSAGE_SELECT_FIELDS)
      .from(messages)
      .innerJoin(users, eq(messages.userId, users.id))
      .where(eq(messages.id, inserted.id))
      .limit(1);

    const [hydrated] = await hydrateMessages([row], params.userId);
    return hydrated;
  } catch (error) {
    wrapDbError('insertMessage', error);
  }
}

export async function editMessageBody(
  messageId: number,
  userId: number,
  body: string,
): Promise<{ id: number; roomId: number; body: string; editedAt: string } | null> {
  try {
    const now = new Date();
    const [updated] = await db
      .update(messages)
      .set({ body, editedAt: now })
      .where(
        and(
          eq(messages.id, messageId),
          eq(messages.userId, userId),
          isNull(messages.deletedAt),
        ),
      )
      .returning({
        id: messages.id,
        roomId: messages.roomId,
        body: messages.body,
        editedAt: messages.editedAt,
      });
    if (!updated) return null;
    return {
      id: updated.id,
      roomId: updated.roomId,
      body: updated.body,
      editedAt: (updated.editedAt ?? now).toISOString(),
    };
  } catch (error) {
    wrapDbError('editMessageBody', error);
  }
}

export async function toggleMessageReaction(params: {
  messageId: number;
  roomId: number;
  userId: number;
  emoji: string;
}): Promise<ReactionSummary[] | null> {
  try {
    const [msg] = await db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.id, params.messageId),
          eq(messages.roomId, params.roomId),
          isNull(messages.deletedAt),
        ),
      )
      .limit(1);
    if (!msg) return null;

    const [existing] = await db
      .select({ id: messageReactions.id })
      .from(messageReactions)
      .where(
        and(
          eq(messageReactions.messageId, params.messageId),
          eq(messageReactions.userId, params.userId),
          eq(messageReactions.emoji, params.emoji),
        ),
      )
      .limit(1);

    if (existing) {
      await db.delete(messageReactions).where(eq(messageReactions.id, existing.id));
    } else {
      await db
        .insert(messageReactions)
        .values({
          messageId: params.messageId,
          userId: params.userId,
          emoji: params.emoji,
        })
        .onConflictDoNothing();
    }

    return getMessageReactionsSummary(params.messageId);
  } catch (error) {
    wrapDbError('toggleMessageReaction', error);
  }
}

export async function setMessagePinned(params: {
  messageId: number;
  roomId: number;
  userId: number;
  pinned: boolean;
}): Promise<ChatMessage | null> {
  try {
    const [updated] = await db
      .update(messages)
      .set({
        isPinned: params.pinned,
        pinnedById: params.pinned ? params.userId : null,
      })
      .where(
        and(
          eq(messages.id, params.messageId),
          eq(messages.roomId, params.roomId),
          isNull(messages.deletedAt),
        ),
      )
      .returning({ id: messages.id });
    if (!updated) return null;

    const [row] = await db
      .select(MESSAGE_SELECT_FIELDS)
      .from(messages)
      .innerJoin(users, eq(messages.userId, users.id))
      .where(eq(messages.id, updated.id))
      .limit(1);
    const [hydrated] = await hydrateMessages([row]);
    return hydrated;
  } catch (error) {
    wrapDbError('setMessagePinned', error);
  }
}

export async function softDeleteMessage(messageId: number, userId: number): Promise<boolean> {
  try {
    const [updated] = await db
      .update(messages)
      .set({ deletedAt: new Date(), isPinned: false })
      .where(and(eq(messages.id, messageId), eq(messages.userId, userId), isNull(messages.deletedAt)))
      .returning({ id: messages.id });
    return Boolean(updated);
  } catch (error) {
    wrapDbError('softDeleteMessage', error);
  }
}

export async function createPhoneOtp(phoneNumber: string, code: string): Promise<{ expiresAt: Date }> {
  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const codeHash = crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await db.delete(phoneOtps).where(
      and(eq(phoneOtps.phoneNumber, phoneNumber), isNull(phoneOtps.verifiedAt)),
    );

    await db.insert(phoneOtps).values({
      phoneNumber,
      codeHash,
      salt,
      expiresAt,
    });

    return { expiresAt };
  } catch (error) {
    wrapDbError('createPhoneOtp', error);
  }
}

export async function getRecentOtpCreatedAt(phoneNumber: string): Promise<Date | null> {
  try {
    const [row] = await db
      .select({ createdAt: phoneOtps.createdAt })
      .from(phoneOtps)
      .where(and(eq(phoneOtps.phoneNumber, phoneNumber), isNull(phoneOtps.verifiedAt)))
      .orderBy(desc(phoneOtps.createdAt))
      .limit(1);
    return row?.createdAt ?? null;
  } catch (error) {
    wrapDbError('getRecentOtpCreatedAt', error);
  }
}

export async function verifyPhoneOtpRecord(
  phoneNumber: string,
  code: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    const [record] = await db
      .select()
      .from(phoneOtps)
      .where(and(eq(phoneOtps.phoneNumber, phoneNumber), isNull(phoneOtps.verifiedAt)))
      .orderBy(desc(phoneOtps.createdAt))
      .limit(1);

    if (!record) {
      return { ok: false, reason: 'Kode OTP tidak ditemukan. Silakan minta kode baru.' };
    }
    if (record.expiresAt.getTime() < Date.now()) {
      return { ok: false, reason: 'Kode OTP sudah kedaluwarsa. Silakan kirim ulang kode.' };
    }
    if (record.attempts >= 5) {
      return { ok: false, reason: 'Terlalu banyak percobaan salah. Silakan kirim ulang kode OTP.' };
    }

    const candidateHash = crypto
      .createHash('sha256')
      .update(`${record.salt}:${code}`)
      .digest('hex');

    const isMatch = crypto.timingSafeEqual(
      Buffer.from(candidateHash, 'hex'),
      Buffer.from(record.codeHash, 'hex'),
    );

    if (!isMatch) {
      await db
        .update(phoneOtps)
        .set({ attempts: record.attempts + 1 })
        .where(eq(phoneOtps.id, record.id));
      return { ok: false, reason: 'Kode OTP yang Anda masukkan salah.' };
    }

    await db
      .update(phoneOtps)
      .set({ verifiedAt: new Date() })
      .where(eq(phoneOtps.id, record.id));

    await db.delete(phoneOtps).where(lte(phoneOtps.expiresAt, new Date(Date.now() - 24 * 60 * 60 * 1000)));
    return { ok: true };
  } catch (error) {
    wrapDbError('verifyPhoneOtpRecord', error);
  }
}

export async function suppressUnusedImportCheck() {
  return ilike;
}
