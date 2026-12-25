import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminCredentials,
  messages,
  roomMembers,
  rooms,
  userLocations,
  userSessions,
  users,
} from '../db/schema.ts';
import {
  issueAdminSessionToken,
  verifyAdminSessionToken,
  verifyAuthToken,
} from '../lib/session.ts';
import {
  validateAdminUserPatch,
  type AdminUserDTO,
  type AdminUserRole,
} from '../utils/adminLogic.ts';

interface AdminRouteDeps {
  getOnlineUserIds: () => number[];
  broadcastGlobal: (payload: unknown) => void;
}

interface AdminRequest extends Request {
  adminUsername?: string;
}

const SCRYPT_KEY_LEN = 64;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 15;
const failedLoginBuckets = new Map<string, { count: number; resetAt: number }>();

function getEnvAdminPasscode(): string {
  return (process.env['ADMIN_PASSCODE'] || '').trim();
}

function hashPasswordScrypt(password: string, saltHex: string): Buffer {
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), SCRYPT_KEY_LEN);
}

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0]!.trim();
  }
  return req.ip || 'unknown';
}

function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const bucket = failedLoginBuckets.get(key);
  if (!bucket || now > bucket.resetAt) return true;
  return bucket.count < LOGIN_MAX_ATTEMPTS;
}

function recordFailedLogin(key: string): void {
  const now = Date.now();
  const existing = failedLoginBuckets.get(key);
  if (!existing || now > existing.resetAt) {
    failedLoginBuckets.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

function clearFailedLogin(key: string): void {
  failedLoginBuckets.delete(key);
}

function toSafeRole(role: string | null | undefined): AdminUserRole {
  if (role === 'admin' || role === 'moderator' || role === 'user') return role;
  return 'user';
}

function mapUserRowToDto(
  u: typeof users.$inferSelect,
  onlineSet: Set<number>,
  roomCountMap: Map<number, number>,
  msgCountMap: Map<number, number>,
): AdminUserDTO {
  return {
    id: u.id,
    uid: u.uid,
    displayName: u.displayName,
    username: u.username ?? null,
    email: u.email ?? null,
    phoneNumber: u.phoneNumber ?? null,
    about: u.about,
    avatarUrl: u.avatarUrl ?? null,
    authProvider: u.authProvider,
    role: toSafeRole(u.role),
    isVerified: Boolean(u.isVerified),
    isSuspended: Boolean(u.isSuspended),
    isOnline: onlineSet.has(u.id),
    roomCount: roomCountMap.get(u.id) ?? 0,
    messageCount: msgCountMap.get(u.id) ?? 0,
    createdAt: u.createdAt.toISOString(),
    lastSeenAt: u.lastSeenAt.toISOString(),
  };
}

async function requireAdmin(
  req: AdminRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Akses admin diperlukan. Silakan masuk sebagai admin.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token admin tidak valid.' });
    return;
  }

  // 1) Check dedicated HMAC-signed admin token (from /api/admin/login or /api/admin/setup)
  const adminPrincipal = verifyAdminSessionToken(token);
  if (adminPrincipal) {
    req.adminUsername = adminPrincipal.username;
    next();
    return;
  }

  // 2) Allow signed-in app user whose database role is explicitly 'admin'
  try {
    const userPrincipal = await verifyAuthToken(token);
    if (userPrincipal) {
      const [row] = await db
        .select({ id: users.id, displayName: users.displayName, role: users.role, isSuspended: users.isSuspended })
        .from(users)
        .where(eq(users.uid, userPrincipal.uid))
        .limit(1);
      if (row && row.role === 'admin' && !row.isSuspended) {
        req.adminUsername = row.displayName;
        next();
        return;
      }
    }
  } catch {
    // Fall through to 403/401
  }

  res.status(403).json({ error: 'Akses ditolak: hak admin diperlukan.' });
}

export function registerAdminRoutes(app: Express, deps: AdminRouteDeps): void {
  // Status check (never leaks hashes, salts, or env values)
  app.get('/api/admin/status', async (_req, res) => {
    try {
      const envPasscode = getEnvAdminPasscode();
      if (envPasscode) {
        res.json({ configured: true, source: 'env', usernameHint: 'admin' });
        return;
      }
      const [existing] = await db
        .select({ username: adminCredentials.username })
        .from(adminCredentials)
        .limit(1);
      if (existing) {
        res.json({ configured: true, source: 'db', usernameHint: existing.username });
        return;
      }
      res.json({ configured: false, source: 'none', usernameHint: null });
    } catch (err) {
      console.error('GET /api/admin/status error:', err);
      res.status(500).json({ error: 'Gagal memeriksa status admin.' });
    }
  });

  // One-time first-run admin credential claim (locked once claimed or when ADMIN_PASSCODE env is set)
  app.post('/api/admin/setup', async (req, res) => {
    try {
      if (getEnvAdminPasscode()) {
        res.status(409).json({
          error: 'Password admin sudah diatur melalui variabel lingkungan server.',
        });
        return;
      }
      const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : 'admin';
      const username = rawUsername.slice(0, 60) || 'admin';
      const password =
        typeof req.body?.pin === 'string'
          ? req.body.pin.trim()
          : typeof req.body?.password === 'string'
            ? req.body.password.trim()
            : '';

      if (password.length < 6 || password.length > 256) {
        res.status(400).json({ error: 'Kode PIN admin harus terdiri dari 6 hingga 256 karakter.' });
        return;
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPasswordScrypt(password, salt).toString('hex');

      const claimed = await db.transaction(async (tx) => {
        const existingRows = await tx
          .select({ id: adminCredentials.id })
          .from(adminCredentials)
          .limit(1);
        if (existingRows.length > 0) {
          return false;
        }
        await tx.insert(adminCredentials).values({
          username,
          passwordHash,
          salt,
        });
        return true;
      });

      if (!claimed) {
        res.status(409).json({
          error: 'Akun admin sudah pernah dibuat. Silakan masuk dengan password yang ada.',
        });
        return;
      }

      const token = issueAdminSessionToken({ username, source: 'db' });
      res.status(201).json({ token, admin: { username, source: 'db' } });
    } catch (err) {
      console.error('POST /api/admin/setup error:', err);
      res.status(500).json({ error: 'Gagal menyiapkan akun admin.' });
    }
  });

  // Admin login
  app.post('/api/admin/login', async (req, res) => {
    const clientKey = getClientKey(req);
    if (!checkLoginRateLimit(clientKey)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan masuk gagal. Silakan tunggu beberapa menit.',
      });
      return;
    }

    try {
      const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password =
        typeof req.body?.pin === 'string'
          ? req.body.pin.trim()
          : typeof req.body?.password === 'string'
            ? req.body.password.trim()
            : '';
      if (!password) {
        res.status(400).json({ error: 'Masukkan kode PIN admin.' });
        return;
      }

      const envPasscode = getEnvAdminPasscode();
      if (envPasscode) {
        if (!safeEqualStrings(password, envPasscode)) {
          recordFailedLogin(clientKey);
          res.status(401).json({ error: 'Kode PIN admin salah.' });
          return;
        }
        clearFailedLogin(clientKey);
        const username = rawUsername || 'admin';
        const token = issueAdminSessionToken({ username, source: 'env' });
        res.json({ token, admin: { username, source: 'env' } });
        return;
      }

      const [cred] = await db.select().from(adminCredentials).limit(1);
      if (!cred) {
        res.status(409).json({
          error: 'Akun admin belum dibuat. Silakan buat akun admin pertama terlebih dahulu.',
        });
        return;
      }

      const candidateBuf = hashPasswordScrypt(password, cred.salt);
      const storedBuf = Buffer.from(cred.passwordHash, 'hex');
      const passwordOk =
        candidateBuf.length === storedBuf.length &&
        crypto.timingSafeEqual(candidateBuf, storedBuf);
      const usernameOk =
        !rawUsername || rawUsername.toLowerCase() === cred.username.toLowerCase();

      if (!passwordOk || !usernameOk) {
        recordFailedLogin(clientKey);
        res.status(401).json({ error: 'Kode PIN admin tidak cocok.' });
        return;
      }

      clearFailedLogin(clientKey);
      const token = issueAdminSessionToken({ username: cred.username, source: 'db' });
      res.json({ token, admin: { username: cred.username, source: 'db' } });
    } catch (err) {
      console.error('POST /api/admin/login error:', err);
      res.status(500).json({ error: 'Gagal memproses login admin.' });
    }
  });

  // Full admin overview: stats + all users enriched with live online status & counts
  app.get('/api/admin/overview', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const onlineIds = deps.getOnlineUserIds();
      const onlineSet = new Set(onlineIds);

      const [allUsers, roomCountsRows, msgCountsRows, totalRoomsRows, totalMsgsRows] =
        await Promise.all([
          db.select().from(users).orderBy(desc(users.lastSeenAt), desc(users.id)),
          db
            .select({
              userId: roomMembers.userId,
              count: sql<number>`count(*)::int`,
            })
            .from(roomMembers)
            .groupBy(roomMembers.userId),
          db
            .select({
              userId: messages.userId,
              count: sql<number>`count(*)::int`,
            })
            .from(messages)
            .groupBy(messages.userId),
          db.select({ count: sql<number>`count(*)::int` }).from(rooms),
          db.select({ count: sql<number>`count(*)::int` }).from(messages),
        ]);

      const roomCountMap = new Map<number, number>(
        roomCountsRows.map((r) => [r.userId, Number(r.count || 0)]),
      );
      const msgCountMap = new Map<number, number>(
        msgCountsRows.map((r) => [r.userId, Number(r.count || 0)]),
      );

      const userDtos = allUsers.map((u) =>
        mapUserRowToDto(u, onlineSet, roomCountMap, msgCountMap),
      );

      const stats = {
        totalUsers: userDtos.length,
        onlineUsers: userDtos.filter((u) => u.isOnline).length,
        adminUsers: userDtos.filter((u) => u.role === 'admin' || u.role === 'moderator').length,
        suspendedUsers: userDtos.filter((u) => u.isSuspended).length,
        totalRooms: Number(totalRoomsRows[0]?.count || 0),
        totalMessages: Number(totalMsgsRows[0]?.count || 0),
      };

      res.json({
        adminUsername: req.adminUsername || 'admin',
        stats,
        users: userDtos,
        serverTime: new Date().toISOString(),
      });
    } catch (err) {
      console.error('GET /api/admin/overview error:', err);
      res.status(500).json({ error: 'Gagal memuat data pengguna.' });
    }
  });

  // Detailed account inspection for a specific user ID
  app.get('/api/admin/users/:userId/details', requireAdmin, async (req, res) => {
    try {
      const userId = Number(req.params['userId']);
      if (!Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ error: 'ID pengguna tidak valid.' });
        return;
      }

      const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!userRow) {
        res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
        return;
      }

      const onlineSet = new Set(deps.getOnlineUserIds());
      const [joinedRooms, msgCountRow, sessions, locRows] = await Promise.all([
        db
          .select({
            id: rooms.id,
            name: rooms.name,
            isDirect: rooms.isDirect,
            role: roomMembers.role,
            joinedAt: roomMembers.joinedAt,
          })
          .from(roomMembers)
          .innerJoin(rooms, eq(roomMembers.roomId, rooms.id))
          .where(eq(roomMembers.userId, userId))
          .orderBy(desc(roomMembers.joinedAt))
          .limit(30),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(messages)
          .where(eq(messages.userId, userId)),
        db
          .select({
            id: userSessions.id,
            deviceLabel: userSessions.deviceLabel,
            lastActiveAt: userSessions.lastActiveAt,
            revokedAt: userSessions.revokedAt,
          })
          .from(userSessions)
          .where(eq(userSessions.userId, userId))
          .orderBy(desc(userSessions.lastActiveAt))
          .limit(10),
        db
          .select({
            lat: userLocations.lat,
            lng: userLocations.lng,
            label: userLocations.label,
            isSharing: userLocations.isSharing,
            updatedAt: userLocations.updatedAt,
          })
          .from(userLocations)
          .where(eq(userLocations.userId, userId))
          .limit(1),
      ]);

      const roomCountMap = new Map<number, number>([[userId, joinedRooms.length]]);
      const msgCountMap = new Map<number, number>([[userId, Number(msgCountRow[0]?.count || 0)]]);
      const loc = locRows[0];

      res.json({
        user: mapUserRowToDto(userRow, onlineSet, roomCountMap, msgCountMap),
        rooms: joinedRooms.map((r) => ({
          id: r.id,
          name: r.name,
          isDirect: r.isDirect,
          role: r.role,
          joinedAt: r.joinedAt.toISOString(),
        })),
        sessions: sessions.map((s) => ({
          id: s.id,
          deviceLabel: s.deviceLabel,
          lastActiveAt: s.lastActiveAt.toISOString(),
          revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
        })),
        location: loc
          ? {
              lat: loc.lat,
              lng: loc.lng,
              label: loc.label,
              isSharing: loc.isSharing,
              updatedAt: loc.updatedAt.toISOString(),
            }
          : null,
      });
    } catch (err) {
      console.error('GET /api/admin/users/:userId/details error:', err);
      res.status(500).json({ error: 'Gagal memuat detail pengguna.' });
    }
  });

  // Create user directly from Admin dashboard
  app.post('/api/admin/users', requireAdmin, async (req, res) => {
    try {
      const checked = validateAdminUserPatch(req.body || {});
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }
      if (!checked.data.displayName) {
        res.status(400).json({ error: 'Nama tampilan wajib diisi.' });
        return;
      }

      const generatedUid = checked.data.phoneNumber
        ? `phone:${checked.data.phoneNumber.replace(/\s+/g, '')}`
        : `admin:${crypto.randomUUID()}`;

      const [created] = await db
        .insert(users)
        .values({
          uid: generatedUid,
          displayName: checked.data.displayName,
          username: checked.data.username ?? null,
          email: checked.data.email ?? null,
          phoneNumber: checked.data.phoneNumber ?? null,
          about: checked.data.about ?? 'Hai! Saya menggunakan Obrol.',
          avatarUrl: checked.data.avatarUrl ?? null,
          authProvider: checked.data.phoneNumber ? 'phone' : 'admin',
          role: checked.data.role ?? 'user',
          isVerified: checked.data.isVerified ?? false,
          isSuspended: checked.data.isSuspended ?? false,
        })
        .returning();

      const dto = mapUserRowToDto(
        created!,
        new Set(deps.getOnlineUserIds()),
        new Map(),
        new Map(),
      );

      deps.broadcastGlobal({
        type: 'admin:user_updated',
        userId: dto.id,
      });

      res.status(201).json({ user: dto });
    } catch (err: unknown) {
      const pgCode =
        typeof err === 'object' && err && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (pgCode === '23505') {
        res.status(409).json({ error: 'Nomor telepon atau UID tersebut sudah terdaftar.' });
        return;
      }
      console.error('POST /api/admin/users error:', err);
      res.status(500).json({ error: 'Gagal membuat akun pengguna baru.' });
    }
  });

  // Direct inline/modal edit of any user account
  app.patch('/api/admin/users/:userId', requireAdmin, async (req, res) => {
    try {
      const userId = Number(req.params['userId']);
      if (!Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ error: 'ID pengguna tidak valid.' });
        return;
      }

      const checked = validateAdminUserPatch(req.body || {});
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }

      const patchValues: Partial<typeof users.$inferInsert> = {};
      if ('displayName' in checked.data) patchValues.displayName = checked.data.displayName;
      if ('username' in checked.data) patchValues.username = checked.data.username;
      if ('email' in checked.data) patchValues.email = checked.data.email;
      if ('phoneNumber' in checked.data) patchValues.phoneNumber = checked.data.phoneNumber;
      if ('about' in checked.data) patchValues.about = checked.data.about;
      if ('avatarUrl' in checked.data) patchValues.avatarUrl = checked.data.avatarUrl;
      if ('role' in checked.data) patchValues.role = checked.data.role;
      if ('isVerified' in checked.data) patchValues.isVerified = checked.data.isVerified;
      if ('isSuspended' in checked.data) patchValues.isSuspended = checked.data.isSuspended;

      if (Object.keys(patchValues).length === 0) {
        res.status(400).json({ error: 'Tidak ada perubahan yang dikirim.' });
        return;
      }

      const [updated] = await db
        .update(users)
        .set(patchValues)
        .where(eq(users.id, userId))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
        return;
      }

      const [rcRows, mcRows] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(roomMembers)
          .where(eq(roomMembers.userId, userId)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(messages)
          .where(eq(messages.userId, userId)),
      ]);

      const dto = mapUserRowToDto(
        updated,
        new Set(deps.getOnlineUserIds()),
        new Map([[userId, Number(rcRows[0]?.count || 0)]]),
        new Map([[userId, Number(mcRows[0]?.count || 0)]]),
      );

      deps.broadcastGlobal({
        type: 'user:updated',
        user: {
          id: dto.id,
          displayName: dto.displayName,
          avatarUrl: dto.avatarUrl,
        },
      });

      res.json({ user: dto });
    } catch (err) {
      console.error('PATCH /api/admin/users/:userId error:', err);
      res.status(500).json({ error: 'Gagal menyimpan perubahan akun pengguna.' });
    }
  });

  // Delete user account permanently
  app.delete('/api/admin/users/:userId', requireAdmin, async (req, res) => {
    try {
      const userId = Number(req.params['userId']);
      if (!Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ error: 'ID pengguna tidak valid.' });
        return;
      }

      const [deleted] = await db
        .delete(users)
        .where(eq(users.id, userId))
        .returning({ id: users.id, displayName: users.displayName });

      if (!deleted) {
        res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
        return;
      }

      deps.broadcastGlobal({
        type: 'admin:user_deleted',
        userId: deleted.id,
      });

      res.json({ ok: true, deletedId: deleted.id });
    } catch (err) {
      console.error('DELETE /api/admin/users/:userId error:', err);
      res.status(500).json({ error: 'Gagal menghapus akun pengguna.' });
    }
  });
}
