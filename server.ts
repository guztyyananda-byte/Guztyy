import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_ROOM_SLUGS,
  createPhoneOtp,
  createRoom,
  deleteRoomById,
  editMessageBody,
  getMessageAttachment,
  getOrCreateDirectRoom,
  getPinnedMessages,
  getRecentOtpCreatedAt,
  getRoomById,
  getRoomMemberIds,
  getRoomMembers,
  getRoomMessages,
  getUserById,
  insertMessage,
  isUserInRoom,
  joinRoomByInviteCode,
  joinRoomMember,
  listOtherUsers,
  listRoomsForUser,
  markRoomRead,
  resetRoomInviteCode,
  searchRoomMessages,
  setMessagePinned,
  softDeleteMessage,
  toggleMessageReaction,
  updateRoomMeta,
  updateUserDisplayName,
  upsertUser,
  verifyPhoneOtpRecord,
} from './src/db/queries.ts';
import { createPool } from './src/db/index.ts';
import { issuePhoneSessionToken, verifyAuthToken } from './src/lib/session.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  MAX_ATTACHMENT_BYTES,
  isAllowedAttachmentMime,
  isImageMime,
  isValidPhoneNumber,
  normalizePhoneNumber,
  slugifyRoomName,
} from './src/utils/chatLogic.ts';
import { getMemberRole, recordUserSession } from './src/db/queriesSocial.ts';
import { registerSocialRoutes } from './src/server/socialRoutes.ts';
import { registerAdminRoutes } from './src/server/adminRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

const app = express();
app.set('trust proxy', 1);
const jsonSmall = express.json({ limit: '64kb' });
const jsonUpload = express.json({ limit: '5mb' });

// Apply small body parser globally except upload / media endpoints
app.use((req, res, next) => {
  if (
    req.method === 'POST' &&
    (req.path.endsWith('/upload') ||
      req.path === '/api/status' ||
      req.path.endsWith('/posts'))
  ) {
    next();
    return;
  }
  jsonSmall(req, res, next);
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

async function sendTwilioSms(to: string, code: string): Promise<boolean> {
  const sid = process.env['TWILIO_ACCOUNT_SID']?.trim();
  const token = process.env['TWILIO_AUTH_TOKEN']?.trim();
  const from = process.env['TWILIO_FROM_NUMBER']?.trim();
  if (!sid || !token || !from) return false;

  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
  const auth = Buffer.from(`${sid}:${token}`).toString('base64');
  const body = new URLSearchParams({
    To: to,
    From: from,
    Body: `Kode verifikasi Obrol Anda: ${code}. Berlaku selama 5 menit. Jangan bagikan kode ini kepada siapa pun.`,
  });

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    console.error('Twilio SMS send failed:', resp.status, errText);
    throw new Error('Gagal mengirim SMS verifikasi.');
  }
  return true;
}

app.post('/api/auth/phone/send-otp', async (req, res) => {
  try {
    const rawPhone = typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber : '';
    if (!isValidPhoneNumber(rawPhone)) {
      res.status(400).json({ error: 'Nomor telepon tidak valid. Contoh: 081234567890 atau +6281234567890.' });
      return;
    }

    const phoneNumber = normalizePhoneNumber(rawPhone);
    const lastCreated = await getRecentOtpCreatedAt(phoneNumber);
    if (lastCreated && Date.now() - lastCreated.getTime() < 30_000) {
      const waitSec = Math.ceil((30_000 - (Date.now() - lastCreated.getTime())) / 1000);
      res.status(429).json({
        error: `Tunggu ${waitSec} detik sebelum meminta kode SMS baru.`,
        retryAfterSec: waitSec,
      });
      return;
    }

    const hasTwilio = Boolean(
      process.env['TWILIO_ACCOUNT_SID']?.trim() &&
        process.env['TWILIO_AUTH_TOKEN']?.trim() &&
        process.env['TWILIO_FROM_NUMBER']?.trim(),
    );

    if (!hasTwilio && isProduction) {
      res.status(503).json({
        error: 'Layanan SMS belum dikonfigurasi pada server produksi. Atur kredensial Twilio di pengaturan Secrets.',
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const { expiresAt } = await createPhoneOtp(phoneNumber, code);

    let smsDelivered = false;
    if (hasTwilio) {
      smsDelivered = await sendTwilioSms(phoneNumber, code);
    }

    res.json({
      ok: true,
      phoneNumber,
      expiresAt: expiresAt.toISOString(),
      smsDelivered,
      resendAfterSec: 30,
      ...(!hasTwilio && !isProduction ? { previewCode: code } : {}),
    });
  } catch (error) {
    console.error('send-otp failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal mengirim kode OTP.' });
  }
});

app.post('/api/auth/phone/verify-otp', async (req, res) => {
  try {
    const rawPhone = typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber : '';
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.replace(/\D/g, '') : '';
    const rawDisplayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';

    if (!isValidPhoneNumber(rawPhone)) {
      res.status(400).json({ error: 'Nomor telepon tidak valid.' });
      return;
    }
    if (rawCode.length !== 6) {
      res.status(400).json({ error: 'Masukkan 6 digit kode OTP yang benar.' });
      return;
    }

    const phoneNumber = normalizePhoneNumber(rawPhone);
    const check = await verifyPhoneOtpRecord(phoneNumber, rawCode);
    if (!check.ok) {
      res.status(400).json({ error: check.reason });
      return;
    }

    const uid = `phone:${phoneNumber}`;
    const displayName = rawDisplayName || `Pengguna ${phoneNumber.slice(-4)}`;
    const user = await upsertUser({
      uid,
      phoneNumber,
      displayName,
      authProvider: 'phone',
    });

    const token = issuePhoneSessionToken({
      uid: user.uid,
      phoneNumber,
      displayName: user.displayName,
    });

    res.json({
      ok: true,
      token,
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        phoneNumber: user.phoneNumber,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        authProvider: user.authProvider,
      },
    });
  } catch (error) {
    console.error('verify-otp failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal memverifikasi kode OTP.' });
  }
});

async function ensurePrincipalUser(req: AuthRequest) {
  const p = req.principal!;
  return upsertUser({
    uid: p.uid,
    email: p.email,
    phoneNumber: p.phoneNumber,
    displayName: p.displayName,
    avatarUrl: p.avatarUrl,
    authProvider: p.authProvider,
  });
}

async function assertRoomAccess(roomId: number, userId: number) {
  const room = await getRoomById(roomId);
  if (!room) return { ok: false as const, status: 404, error: 'Ruang tidak ditemukan.' };
  if (room.isPrivate || room.isDirect) {
    const allowed = await isUserInRoom(roomId, userId);
    if (!allowed) {
      return { ok: false as const, status: 403, error: 'Anda tidak memiliki akses ke ruang ini.' };
    }
  } else {
    await joinRoomMember(roomId, userId, 'member');
  }
  return { ok: true as const, room };
}

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token) {
      const sid = crypto.createHash('sha256').update(token).digest('hex').slice(0, 32);
      recordUserSession({
        userId: user.id,
        sessionId: sid,
        userAgent: String(req.headers['user-agent'] || ''),
      }).catch(() => undefined);
    }
    res.json({
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        phoneNumber: user.phoneNumber,
        username: user.username,
        about: user.about,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        authProvider: user.authProvider,
        hasTwoFactorPin: Boolean(user.twoFactorPinHash),
        hasChatLockPin: Boolean(user.chatLockPinHash),
      },
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal memuat profil.' });
  }
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const name = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
    if (name.length < 2 || name.length > 60) {
      res.status(400).json({ error: 'Nama tampilan harus antara 2 sampai 60 karakter.' });
      return;
    }
    await ensurePrincipalUser(req);
    const updated = await updateUserDisplayName(req.principal!.uid, name);
    if (!updated) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    res.json({
      user: {
        id: updated.id,
        uid: updated.uid,
        email: updated.email,
        phoneNumber: updated.phoneNumber,
        displayName: updated.displayName,
        avatarUrl: updated.avatarUrl,
        authProvider: updated.authProvider,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal memperbarui profil.' });
  }
});

app.get('/api/users', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const directory = await listOtherUsers(user.id);
    res.json({ users: directory, onlineUserIds: getOnlineUserIds() });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal memuat daftar pengguna.' });
  }
});

app.get('/api/rooms', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const roomList = await listRoomsForUser(user.id);
    res.json({ rooms: roomList, onlineUserIds: getOnlineUserIds() });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal memuat ruang chat.' });
  }
});

app.post('/api/rooms', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const isPrivate = Boolean(req.body?.isPrivate);

    if (name.length < 2 || name.length > 60) {
      res.status(400).json({ error: 'Nama ruang harus antara 2 sampai 60 karakter.' });
      return;
    }

    const room = await createRoom({
      slug: slugifyRoomName(name),
      name,
      description,
      isPrivate,
      createdById: user.id,
    });

    const summary = {
      id: room.id,
      slug: room.slug,
      name: room.name,
      description: room.description,
      isPrivate: room.isPrivate,
      isDirect: false,
      createdById: room.createdById,
      inviteCode: room.inviteCode,
      dmPartner: null,
      memberCount: 1,
      unreadCount: 0,
      lastMessage: null,
      updatedAt: room.updatedAt.toISOString(),
    };

    if (!room.isPrivate) {
      broadcastGlobal({ type: 'room:created', room: summary });
    }

    res.status(201).json({ room: summary });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal membuat ruang chat.' });
  }
});

app.post('/api/rooms/dm', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const targetUserId = Number(req.body?.targetUserId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId === user.id) {
      res.status(400).json({ error: 'Pengguna tujuan tidak valid.' });
      return;
    }

    const target = await getUserById(targetUserId);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    const room = await getOrCreateDirectRoom(user.id, targetUserId);
    const callerRoomSummary = {
      id: room.id,
      slug: room.slug,
      name: target.displayName,
      description: 'Obrolan pribadi 1 lawan 1',
      isPrivate: true,
      isDirect: true,
      createdById: room.createdById,
      inviteCode: null,
      dmPartner: {
        id: target.id,
        uid: target.uid,
        displayName: target.displayName,
        avatarUrl: target.avatarUrl,
        authProvider: target.authProvider,
      },
      memberCount: 2,
      unreadCount: 0,
      lastMessage: null,
      updatedAt: room.updatedAt.toISOString(),
    };

    const targetRoomSummary = {
      ...callerRoomSummary,
      name: user.displayName,
      dmPartner: {
        id: user.id,
        uid: user.uid,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        authProvider: user.authProvider,
      },
    };

    broadcastToUser(target.id, { type: 'room:created', room: targetRoomSummary });
    res.json({ room: callerRoomSummary });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal membuka obrolan pribadi.' });
  }
});

app.patch('/api/rooms/:roomId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const roomId = Number(req.params['roomId']);
    if (!Number.isInteger(roomId) || roomId <= 0) {
      res.status(400).json({ error: 'ID ruang tidak valid.' });
      return;
    }
    const room = await getRoomById(roomId);
    if (!room || room.isDirect) {
      res.status(404).json({ error: 'Ruang tidak ditemukan.' });
      return;
    }
    if (room.createdById !== user.id) {
      res.status(403).json({ error: 'Hanya pembuat ruang yang dapat mengubah pengaturan ini.' });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : room.name;
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : room.description;
    const isPrivate =
      typeof req.body?.isPrivate === 'boolean' ? req.body.isPrivate : room.isPrivate;

    if (name.length < 2 || name.length > 60) {
      res.status(400).json({ error: 'Nama ruang harus antara 2 sampai 60 karakter.' });
      return;
    }

    const updated = await updateRoomMeta({ roomId, name, description, isPrivate });
    if (!updated) {
      res.status(404).json({ error: 'Ruang tidak ditemukan.' });
      return;
    }

    const payload = {
      type: 'room:updated',
      room: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        isPrivate: updated.isPrivate,
        inviteCode: updated.inviteCode,
      },
    };
    if (!updated.isPrivate) {
      broadcastGlobal(payload);
    } else {
      const memberIds = await getRoomMemberIds(roomId);
      broadcastToUsers(memberIds, payload);
    }

    res.json({ room: payload.room });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal memperbarui ruang.' });
  }
});

app.post('/api/rooms/:roomId/reset-invite', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const roomId = Number(req.params['roomId']);
    if (!Number.isInteger(roomId) || roomId <= 0) {
      res.status(400).json({ error: 'ID ruang tidak valid.' });
      return;
    }
    const room = await getRoomById(roomId);
    if (!room || room.isDirect) {
      res.status(404).json({ error: 'Ruang tidak ditemukan.' });
      return;
    }
    if (room.createdById !== user.id) {
      res.status(403).json({ error: 'Hanya pembuat ruang yang dapat mereset kode undangan.' });
      return;
    }
    const inviteCode = await resetRoomInviteCode(roomId);
    const payload = {
      type: 'room:updated',
      room: { id: roomId, inviteCode },
    };
    const memberIds = await getRoomMemberIds(roomId);
    broadcastToUsers(memberIds, payload);
    res.json({ inviteCode });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal mereset kode undangan.' });
  }
});

app.delete('/api/rooms/:roomId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const roomId = Number(req.params['roomId']);
    if (!Number.isInteger(roomId) || roomId <= 0) {
      res.status(400).json({ error: 'ID ruang tidak valid.' });
      return;
    }
    const room = await getRoomById(roomId);
    if (!room) {
      res.status(404).json({ error: 'Ruang tidak ditemukan.' });
      return;
    }
    if (DEFAULT_ROOM_SLUGS.has(room.slug)) {
      res.status(400).json({ error: 'Ruang bawaan tidak dapat dihapus.' });
      return;
    }
    if (room.createdById !== user.id) {
      res.status(403).json({ error: 'Hanya pembuat ruang yang dapat menghapus ruang ini.' });
      return;
    }

    const memberIds = await getRoomMemberIds(roomId);
    const deleted = await deleteRoomById(roomId);
    if (!deleted) {
      res.status(404).json({ error: 'Ruang tidak ditemukan.' });
      return;
    }

    if (!room.isPrivate) {
      broadcastGlobal({ type: 'room:deleted', roomId });
    } else {
      broadcastToUsers(memberIds, { type: 'room:deleted', roomId });
    }
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal menghapus ruang.' });
  }
});

app.post('/api/rooms/join', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const inviteCode = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim() : '';
    if (!inviteCode) {
      res.status(400).json({ error: 'Masukkan kode undangan ruang.' });
      return;
    }

    const room = await joinRoomByInviteCode(inviteCode, user.id);
    if (!room) {
      res.status(404).json({ error: 'Kode undangan tidak ditemukan.' });
      return;
    }

    const members = await getRoomMembers(room.id);
    broadcastToRoom(room.id, {
      type: 'room:members_updated',
      roomId: room.id,
      members,
    });
    res.json({ roomId: room.id, name: room.name });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal bergabung ke ruang.' });
  }
});

app.get('/api/rooms/:roomId/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const roomId = Number(req.params['roomId']);
    if (!Number.isInteger(roomId) || roomId <= 0) {
      res.status(400).json({ error: 'ID ruang tidak valid.' });
      return;
    }

    const access = await assertRoomAccess(roomId, user.id);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }

    const readAt = await markRoomRead(roomId, user.id);
    const [msgs, members, pinned] = await Promise.all([
      getRoomMessages(roomId, 120, user.id),
      getRoomMembers(roomId),
      getPinnedMessages(roomId, user.id),
    ]);

    broadcastToRoom(roomId, {
      type: 'room:members_updated',
      roomId,
      members,
    });
    broadcastToRoom(roomId, {
      type: 'room:read',
      roomId,
      userId: user.id,
      lastReadAt: readAt.toISOString(),
    });

    res.json({
      messages: msgs,
      members,
      pinnedMessages: pinned,
      onlineUserIds: getOnlineUserIds(),
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal memuat pesan.' });
  }
});

app.get('/api/rooms/:roomId/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const roomId = Number(req.params['roomId']);
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    if (!Number.isInteger(roomId) || roomId <= 0) {
      res.status(400).json({ error: 'ID ruang tidak valid.' });
      return;
    }
    const access = await assertRoomAccess(roomId, user.id);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const results = q ? await searchRoomMessages(roomId, q) : [];
    res.json({ results });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal mencari pesan.' });
  }
});

app.post('/api/rooms/:roomId/upload', jsonUpload, requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const roomId = Number(req.params['roomId']);
    if (!Number.isInteger(roomId) || roomId <= 0) {
      res.status(400).json({ error: 'ID ruang tidak valid.' });
      return;
    }
    const access = await assertRoomAccess(roomId, user.id);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }

    const fileName =
      typeof req.body?.fileName === 'string'
        ? req.body.fileName.replace(/[\r\n"\\/]+/g, '_').trim().slice(0, 120)
        : '';
    const mimeType =
      typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : '';
    const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data.trim() : '';
    const bodyText = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 2000) : '';
    const replyToId = req.body?.replyToId ? Number(req.body.replyToId) : null;
    const clientTempId =
      typeof req.body?.clientTempId === 'string' ? req.body.clientTempId.slice(0, 64) : null;

    if (!fileName || !base64Data) {
      res.status(400).json({ error: 'Lampiran file tidak lengkap.' });
      return;
    }
    if (!isAllowedAttachmentMime(mimeType)) {
      res.status(400).json({
        error: 'Format file tidak didukung. Gunakan gambar, video MP4/WebM, audio/voice note, PDF, TXT, DOCX, XLSX, atau ZIP.',
      });
      return;
    }

    const pureBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buf = Buffer.from(pureBase64, 'base64');
    if (buf.length === 0 || buf.length > MAX_ATTACHMENT_BYTES) {
      res.status(400).json({ error: 'Ukuran file maksimal 2,5 MB.' });
      return;
    }

    const messageType =
      req.body?.messageType === 'voice' || mimeType.startsWith('audio/')
        ? 'voice'
        : 'text';
    const isViewOnce = Boolean(req.body?.isViewOnce);

    const saved = await insertMessage({
      roomId,
      userId: user.id,
      body: bodyText,
      messageType,
      isViewOnce,
      replyToId: Number.isInteger(replyToId) ? replyToId : null,
      clientTempId,
      attachment: {
        name: fileName,
        mime: mimeType,
        size: buf.length,
        data: pureBase64,
      },
    });

    broadcastToRoom(roomId, {
      type: 'message:new',
      roomId,
      message: saved,
    });
    await emitRoomPreview(access.room, saved);

    res.status(201).json({ message: saved });
  } catch (error) {
    console.error('Upload failed:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Gagal mengunggah file.' });
  }
});

app.get('/api/attachments/:messageId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const messageId = Number(req.params['messageId']);
    if (!Number.isInteger(messageId) || messageId <= 0) {
      res.status(400).json({ error: 'ID lampiran tidak valid.' });
      return;
    }
    const row = await getMessageAttachment(messageId);
    if (!row || row.deletedAt || !row.attachmentData || !row.attachmentMime || !row.attachmentName) {
      res.status(404).json({ error: 'Lampiran tidak ditemukan.' });
      return;
    }
    const access = await assertRoomAccess(row.roomId, user.id);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }

    const buffer = Buffer.from(row.attachmentData, 'base64');
    const safeName = row.attachmentName.replace(/[\r\n"\\/]+/g, '_');
    const isImg = isImageMime(row.attachmentMime);
    res.setHeader('Content-Type', row.attachmentMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader(
      'Content-Disposition',
      `${isImg ? 'inline' : 'attachment'}; filename="${safeName}"`,
    );
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ error: 'Gagal mengunduh lampiran.' });
  }
});

app.post('/api/rooms/:roomId/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const roomId = Number(req.params['roomId']);
    if (!Number.isInteger(roomId) || roomId <= 0) {
      res.status(400).json({ error: 'ID ruang tidak valid.' });
      return;
    }
    const readAt = await markRoomRead(roomId, user.id);
    broadcastToRoom(roomId, {
      type: 'room:read',
      roomId,
      userId: user.id,
      lastReadAt: readAt.toISOString(),
    });
    res.json({ ok: true, lastReadAt: readAt.toISOString() });
  } catch (error) {
    res.status(500).json({ error: 'Gagal memperbarui status baca.' });
  }
});

app.delete('/api/rooms/:roomId/messages/:messageId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const roomId = Number(req.params['roomId']);
    const messageId = Number(req.params['messageId']);
    if (!Number.isInteger(roomId) || !Number.isInteger(messageId)) {
      res.status(400).json({ error: 'Parameter tidak valid.' });
      return;
    }
    const deleted = await softDeleteMessage(messageId, user.id);
    if (!deleted) {
      res.status(404).json({ error: 'Pesan tidak ditemukan atau bukan milik Anda.' });
      return;
    }
    broadcastToRoom(roomId, { type: 'message:deleted', roomId, messageId });
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: 'Gagal menghapus pesan.' });
  }
});

// Explicit consent-based live location sharing endpoints
app.get('/api/locations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const pool = createPool();
    const { rows } = await pool.query<{
      user_id: number;
      uid: string;
      display_name: string;
      avatar_url: string | null;
      lat: number;
      lng: number;
      accuracy: number | null;
      label: string;
      note: string;
      is_sharing: boolean;
      updated_at: Date | string;
    }>(
      `SELECT ul.user_id, u.uid, u.display_name, u.avatar_url,
              ul.lat, ul.lng, ul.accuracy, ul.label, ul.note, ul.is_sharing, ul.updated_at
       FROM user_locations ul
       INNER JOIN users u ON u.id = ul.user_id
       WHERE ul.is_sharing = true OR ul.user_id = $1
       ORDER BY ul.updated_at DESC
       LIMIT 100`,
      [user.id],
    );
    const onlineSet = new Set(getOnlineUserIds());
    const locations = rows.map((r) => ({
      userId: r.user_id,
      uid: r.uid,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      lat: Number(r.lat),
      lng: Number(r.lng),
      accuracy: r.accuracy === null ? null : Number(r.accuracy),
      label: r.label || '',
      note: r.note || '',
      isSharing: Boolean(r.is_sharing),
      updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      isMe: r.user_id === user.id,
      isOnline: onlineSet.has(r.user_id),
    }));
    res.json({ locations });
  } catch (error) {
    console.error('GET /api/locations failed:', error);
    res.status(500).json({ error: 'Gagal memuat data lokasi.' });
  }
});

app.put('/api/locations/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    const accuracyRaw = req.body?.accuracy;
    const accuracy =
      accuracyRaw === null || accuracyRaw === undefined || accuracyRaw === ''
        ? null
        : Number(accuracyRaw);
    const label = String(req.body?.label || '').trim().slice(0, 120);
    const note = String(req.body?.note || '').trim().slice(0, 160);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({ error: 'Koordinat lokasi tidak valid.' });
      return;
    }

    const pool = createPool();
    const { rows } = await pool.query<{ updated_at: Date }>(
      `INSERT INTO user_locations (user_id, lat, lng, accuracy, label, note, is_sharing, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, true, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         lat = EXCLUDED.lat,
         lng = EXCLUDED.lng,
         accuracy = EXCLUDED.accuracy,
         label = EXCLUDED.label,
         note = EXCLUDED.note,
         is_sharing = true,
         updated_at = NOW()
       RETURNING updated_at`,
      [user.id, lat, lng, accuracy !== null && Number.isFinite(accuracy) ? accuracy : null, label, note],
    );

    const payload = {
      userId: user.id,
      uid: user.uid,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      lat,
      lng,
      accuracy: accuracy !== null && Number.isFinite(accuracy) ? accuracy : null,
      label,
      note,
      isSharing: true,
      updatedAt: rows[0]?.updated_at?.toISOString?.() ?? new Date().toISOString(),
      isOnline: true,
    };

    broadcastGlobal({ type: 'location:updated', location: payload });
    res.json({ location: { ...payload, isMe: true } });
  } catch (error) {
    console.error('PUT /api/locations/me failed:', error);
    res.status(500).json({ error: 'Gagal membagikan lokasi.' });
  }
});

app.delete('/api/locations/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await ensurePrincipalUser(req);
    const pool = createPool();
    await pool.query(`DELETE FROM user_locations WHERE user_id = $1`, [user.id]);
    broadcastGlobal({ type: 'location:stopped', userId: user.id });
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/locations/me failed:', error);
    res.status(500).json({ error: 'Gagal menghentikan berbagi lokasi.' });
  }
});

// Mount extended personal messaging routes (Status, Channels, Communities, Calls, Polls, Events, Settings, AI)
registerSocialRoutes(app, {
  jsonUpload,
  ensurePrincipalUser,
  assertRoomAccess,
  broadcastGlobal,
  broadcastToUser,
  broadcastToRoom,
  emitRoomPreview,
});

registerAdminRoutes(app, {
  getOnlineUserIds,
  broadcastGlobal,
});

// HTTP + WebSocket Server
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface ClientConnection {
  ws: WebSocket;
  userId: number;
  uid: string;
  displayName: string;
  roomId: number | null;
  isAlive: boolean;
}

const clients = new Set<ClientConnection>();
const typingByRoom = new Map<number, Map<number, { displayName: string; timer: NodeJS.Timeout }>>();

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getOnlineUserIds(): number[] {
  const ids = new Set<number>();
  for (const c of clients) {
    if (c.userId > 0) ids.add(c.userId);
  }
  return Array.from(ids);
}

function broadcastGlobal(payload: unknown): void {
  const raw = JSON.stringify(payload);
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(raw);
  }
}

function broadcastToUser(userId: number, payload: unknown): void {
  const raw = JSON.stringify(payload);
  for (const c of clients) {
    if (c.userId === userId && c.ws.readyState === WebSocket.OPEN) c.ws.send(raw);
  }
}

function broadcastToUsers(userIds: number[], payload: unknown): void {
  const set = new Set(userIds);
  const raw = JSON.stringify(payload);
  for (const c of clients) {
    if (set.has(c.userId) && c.ws.readyState === WebSocket.OPEN) c.ws.send(raw);
  }
}

function broadcastToRoom(roomId: number, payload: unknown, exclude?: ClientConnection): void {
  const raw = JSON.stringify(payload);
  for (const c of clients) {
    if (c !== exclude && c.roomId === roomId && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(raw);
    }
  }
}

async function emitRoomPreview(
  room: { id: number; isPrivate: boolean; isDirect: boolean },
  saved: {
    id: number;
    body: string;
    attachment?: { name: string } | null;
    sender: { id: number; displayName: string };
    createdAt: string;
  },
) {
  const previewEvent = {
    type: 'room:preview',
    roomId: room.id,
    lastMessage: {
      id: saved.id,
      body:
        saved.body ||
        (saved.attachment ? `Lampiran: ${saved.attachment.name}` : ''),
      senderName: saved.sender.displayName,
      senderId: saved.sender.id,
      createdAt: saved.createdAt,
      hasAttachment: Boolean(saved.attachment),
    },
    isPrivate: room.isPrivate || room.isDirect,
  };

  if (!room.isPrivate && !room.isDirect) {
    broadcastGlobal(previewEvent);
  } else {
    const memberIds = await getRoomMemberIds(room.id).catch(() => []);
    broadcastToUsers(memberIds, previewEvent);
  }
}

function broadcastPresence(): void {
  broadcastGlobal({ type: 'presence:update', onlineUserIds: getOnlineUserIds() });
}

function broadcastTyping(roomId: number): void {
  const roomMap = typingByRoom.get(roomId);
  const users = roomMap
    ? Array.from(roomMap.entries()).map(([id, entry]) => ({
        id,
        displayName: entry.displayName,
      }))
    : [];
  broadcastToRoom(roomId, { type: 'typing:update', roomId, typingUsers: users });
}

function clearUserTyping(roomId: number, userId: number): void {
  const roomMap = typingByRoom.get(roomId);
  if (!roomMap) return;
  const entry = roomMap.get(userId);
  if (!entry) return;
  clearTimeout(entry.timer);
  roomMap.delete(userId);
  if (roomMap.size === 0) typingByRoom.delete(roomId);
  broadcastTyping(roomId);
}

function setUserTyping(roomId: number, userId: number, displayName: string): void {
  let roomMap = typingByRoom.get(roomId);
  if (!roomMap) {
    roomMap = new Map();
    typingByRoom.set(roomId, roomMap);
  }
  const existing = roomMap.get(userId);
  if (existing) clearTimeout(existing.timer);
  const timer = setTimeout(() => {
    clearUserTyping(roomId, userId);
  }, 4500);
  roomMap.set(userId, { displayName, timer });
  broadcastTyping(roomId);
}

wss.on('connection', (ws) => {
  const conn: ClientConnection = {
    ws,
    userId: 0,
    uid: '',
    displayName: '',
    roomId: null,
    isAlive: true,
  };

  ws.on('pong', () => {
    conn.isAlive = true;
  });

  ws.on('message', async (rawData) => {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(rawData.toString()) as Record<string, unknown>;
    } catch {
      sendJson(ws, { type: 'error', message: 'Format pesan WebSocket tidak valid.' });
      return;
    }

    const eventType = typeof data['type'] === 'string' ? data['type'] : '';

    if (eventType === 'auth') {
      const token = typeof data['token'] === 'string' ? data['token'] : '';
      const principal = await verifyAuthToken(token);
      if (!principal) {
        sendJson(ws, { type: 'auth:error', message: 'Autentikasi WebSocket gagal.' });
        ws.close(4001, 'Unauthorized');
        return;
      }
      try {
        const user = await upsertUser({
          uid: principal.uid,
          email: principal.email,
          phoneNumber: principal.phoneNumber,
          displayName: principal.displayName,
          avatarUrl: principal.avatarUrl,
          authProvider: principal.authProvider,
        });
        conn.userId = user.id;
        conn.uid = user.uid;
        conn.displayName = user.displayName;
        clients.add(conn);

        sendJson(ws, {
          type: 'auth:ok',
          user: { id: user.id, uid: user.uid, displayName: user.displayName },
          onlineUserIds: getOnlineUserIds(),
        });
        broadcastPresence();
      } catch (err) {
        console.error('WS auth upsert failed:', err);
        sendJson(ws, { type: 'auth:error', message: 'Gagal menyinkronkan profil.' });
      }
      return;
    }

    if (conn.userId <= 0) {
      sendJson(ws, { type: 'error', message: 'Belum terautentikasi.' });
      return;
    }

    if (eventType === 'room:join') {
      const roomId = Number(data['roomId']);
      if (!Number.isInteger(roomId) || roomId <= 0) return;
      const access = await assertRoomAccess(roomId, conn.userId).catch(() => null);
      if (!access || !access.ok) return;

      if (conn.roomId && conn.roomId !== roomId) {
        clearUserTyping(conn.roomId, conn.userId);
      }
      conn.roomId = roomId;

      const roomMap = typingByRoom.get(roomId);
      const typingUsers = roomMap
        ? Array.from(roomMap.entries())
            .filter(([id]) => id !== conn.userId)
            .map(([id, entry]) => ({ id, displayName: entry.displayName }))
        : [];
      sendJson(ws, { type: 'typing:update', roomId, typingUsers });
      sendJson(ws, { type: 'room:joined', roomId, onlineUserIds: getOnlineUserIds() });
      return;
    }

    if (eventType === 'room:read') {
      const roomId = Number(data['roomId']);
      if (Number.isInteger(roomId) && roomId === conn.roomId) {
        const readAt = await markRoomRead(roomId, conn.userId).catch(() => null);
        if (readAt) {
          broadcastToRoom(roomId, {
            type: 'room:read',
            roomId,
            userId: conn.userId,
            lastReadAt: readAt.toISOString(),
          });
        }
      }
      return;
    }

    if (eventType === 'typing:start') {
      const roomId = Number(data['roomId']);
      if (Number.isInteger(roomId) && roomId === conn.roomId) {
        setUserTyping(roomId, conn.userId, conn.displayName);
      }
      return;
    }

    if (eventType === 'typing:stop') {
      const roomId = Number(data['roomId']);
      if (Number.isInteger(roomId) && roomId === conn.roomId) {
        clearUserTyping(roomId, conn.userId);
      }
      return;
    }

    if (eventType === 'message:send') {
      const roomId = Number(data['roomId']);
      const body = typeof data['body'] === 'string' ? data['body'].trim() : '';
      const replyToId = data['replyToId'] ? Number(data['replyToId']) : null;
      const clientTempId =
        typeof data['clientTempId'] === 'string' ? data['clientTempId'].slice(0, 64) : null;

      if (!Number.isInteger(roomId) || roomId <= 0) return;
      if (!body || body.length > 2000) {
        sendJson(ws, {
          type: 'message:error',
          clientTempId,
          message: 'Pesan harus berisi 1 sampai 2000 karakter.',
        });
        return;
      }

      try {
        const access = await assertRoomAccess(roomId, conn.userId);
        if (!access.ok) {
          sendJson(ws, { type: 'message:error', clientTempId, message: access.error });
          return;
        }
        if (access.room.adminOnly) {
          const role = await getMemberRole(roomId, conn.userId);
          if (access.room.createdById !== conn.userId && role !== 'owner' && role !== 'admin') {
            sendJson(ws, {
              type: 'message:error',
              clientTempId,
              message: 'Hanya admin grup yang dapat mengirim pesan saat mode admin aktif.',
            });
            return;
          }
        }

        const isViewOnce = Boolean(data['isViewOnce']);
        const saved = await insertMessage({
          roomId,
          userId: conn.userId,
          body,
          isViewOnce,
          replyToId: Number.isInteger(replyToId) ? replyToId : null,
          clientTempId,
        });

        clearUserTyping(roomId, conn.userId);
        broadcastToRoom(roomId, { type: 'message:new', roomId, message: saved });
        await emitRoomPreview(access.room, saved);
      } catch (err) {
        console.error('WS message:send failed:', err);
        sendJson(ws, {
          type: 'message:error',
          clientTempId,
          message: 'Gagal menyimpan pesan. Silakan coba lagi.',
        });
      }
      return;
    }

    if (eventType === 'message:edit') {
      const roomId = Number(data['roomId']);
      const messageId = Number(data['messageId']);
      const body = typeof data['body'] === 'string' ? data['body'].trim() : '';
      if (!Number.isInteger(roomId) || !Number.isInteger(messageId) || !body || body.length > 2000) {
        return;
      }
      try {
        const updated = await editMessageBody(messageId, conn.userId, body);
        if (updated && updated.roomId === roomId) {
          broadcastToRoom(roomId, {
            type: 'message:edited',
            roomId,
            messageId: updated.id,
            body: updated.body,
            editedAt: updated.editedAt,
          });
        }
      } catch (err) {
        console.error('WS message:edit failed:', err);
      }
      return;
    }

    if (eventType === 'message:react') {
      const roomId = Number(data['roomId']);
      const messageId = Number(data['messageId']);
      const emoji = typeof data['emoji'] === 'string' ? data['emoji'].trim().slice(0, 12) : '';
      if (!Number.isInteger(roomId) || !Number.isInteger(messageId) || !emoji) return;
      try {
        const access = await assertRoomAccess(roomId, conn.userId);
        if (!access.ok) return;
        const reactions = await toggleMessageReaction({
          messageId,
          roomId,
          userId: conn.userId,
          emoji,
        });
        if (reactions) {
          broadcastToRoom(roomId, {
            type: 'message:reactions',
            roomId,
            messageId,
            reactions,
          });
        }
      } catch (err) {
        console.error('WS message:react failed:', err);
      }
      return;
    }

    if (eventType === 'message:pin') {
      const roomId = Number(data['roomId']);
      const messageId = Number(data['messageId']);
      const pinned = Boolean(data['pinned']);
      if (!Number.isInteger(roomId) || !Number.isInteger(messageId)) return;
      try {
        const access = await assertRoomAccess(roomId, conn.userId);
        if (!access.ok) return;
        const updatedMsg = await setMessagePinned({
          messageId,
          roomId,
          userId: conn.userId,
          pinned,
        });
        if (updatedMsg) {
          broadcastToRoom(roomId, {
            type: 'message:pinned',
            roomId,
            messageId,
            isPinned: pinned,
            message: updatedMsg,
          });
        }
      } catch (err) {
        console.error('WS message:pin failed:', err);
      }
      return;
    }

    if (eventType === 'message:delete') {
      const roomId = Number(data['roomId']);
      const messageId = Number(data['messageId']);
      if (!Number.isInteger(roomId) || !Number.isInteger(messageId)) return;
      try {
        const deleted = await softDeleteMessage(messageId, conn.userId);
        if (deleted) {
          broadcastToRoom(roomId, { type: 'message:deleted', roomId, messageId });
        }
      } catch (err) {
        console.error('WS message:delete failed:', err);
      }
      return;
    }

    if (eventType === 'profile:updated') {
      const displayName =
        typeof data['displayName'] === 'string' ? data['displayName'].trim().slice(0, 60) : '';
      if (displayName.length >= 2) conn.displayName = displayName;
      return;
    }

    // WebRTC 1-on-1 call signaling relay
    if (
      eventType === 'call:invite' ||
      eventType === 'call:accept' ||
      eventType === 'call:decline' ||
      eventType === 'call:offer' ||
      eventType === 'call:answer' ||
      eventType === 'call:ice' ||
      eventType === 'call:end'
    ) {
      const targetUserId = Number(data['targetUserId']);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) return;
      broadcastToUser(targetUserId, {
        ...data,
        fromUserId: conn.userId,
        fromDisplayName: conn.displayName,
      });
    }
  });

  ws.on('close', () => {
    clients.delete(conn);
    if (conn.roomId && conn.userId > 0) {
      clearUserTyping(conn.roomId, conn.userId);
    }
    broadcastPresence();
  });
});

const heartbeat = setInterval(() => {
  for (const c of clients) {
    if (!c.isAlive) {
      c.ws.terminate();
      clients.delete(c);
      continue;
    }
    c.isAlive = false;
    c.ws.ping();
  }
}, 30_000);

wss.on('close', () => {
  clearInterval(heartbeat);
});

async function start(): Promise<void> {
  // Ensure user_locations table exists idempotently
  await createPool().query(`
    CREATE TABLE IF NOT EXISTS user_locations (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      lat DOUBLE PRECISION NOT NULL,
      lng DOUBLE PRECISION NOT NULL,
      accuracy DOUBLE PRECISION,
      label TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      is_sharing BOOLEAN NOT NULL DEFAULT true,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `).catch((err) => console.error('ensure user_locations failed:', err));

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Obrol server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
