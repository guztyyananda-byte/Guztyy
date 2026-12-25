import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAdminUsers,
  formatAdminLastSeen,
  isValidUserRole,
  sanitizeAvatarUrl,
  validateAdminUserPatch,
  type AdminUserDTO,
} from './adminLogic.ts';

const SAMPLE_USERS: AdminUserDTO[] = [
  {
    id: 195,
    uid: 'phone:+6283168307088',
    displayName: 'Apa',
    username: 'apa_id',
    email: null,
    phoneNumber: '+6283168307088',
    about: 'Hai! Saya menggunakan Obrol.',
    avatarUrl: null,
    authProvider: 'phone',
    role: 'user',
    isVerified: false,
    isSuspended: false,
    isOnline: true,
    roomCount: 1,
    messageCount: 12,
    createdAt: '2026-12-21T17:50:47.000Z',
    lastSeenAt: '2026-12-25T13:00:00.000Z',
  },
  {
    id: 205,
    uid: 'google-205',
    displayName: 'Guztyy Ananda',
    username: 'guztyy',
    email: 'guztyyananda@gmail.com',
    phoneNumber: null,
    about: 'Admin utama',
    avatarUrl: 'https://example.com/a.png',
    authProvider: 'google',
    role: 'admin',
    isVerified: true,
    isSuspended: false,
    isOnline: false,
    roomCount: 2,
    messageCount: 24,
    createdAt: '2026-12-24T19:16:55.000Z',
    lastSeenAt: '2026-12-25T12:50:00.000Z',
  },
];

test('isValidUserRole accepts only user, moderator, admin', () => {
  assert.equal(isValidUserRole('user'), true);
  assert.equal(isValidUserRole('moderator'), true);
  assert.equal(isValidUserRole('admin'), true);
  assert.equal(isValidUserRole('superadmin'), false);
  assert.equal(isValidUserRole(''), false);
});

test('sanitizeAvatarUrl rejects unsafe schemes and allows https/http', () => {
  assert.deepEqual(sanitizeAvatarUrl(''), { ok: true, value: null });
  assert.deepEqual(sanitizeAvatarUrl('https://cdn.example.com/pic.jpg'), {
    ok: true,
    value: 'https://cdn.example.com/pic.jpg',
  });
  assert.equal(sanitizeAvatarUrl('javascript:alert(1)').ok, false);
  assert.equal(sanitizeAvatarUrl('data:text/html,<script>').ok, false);
});

test('filterAdminUsers supports #ID search, text search, and status filters', () => {
  assert.equal(filterAdminUsers(SAMPLE_USERS, '#195', 'all').length, 1);
  assert.equal(filterAdminUsers(SAMPLE_USERS, '#195', 'all')[0]?.id, 195);
  assert.equal(filterAdminUsers(SAMPLE_USERS, 'guztyy', 'all')[0]?.id, 205);
  assert.equal(filterAdminUsers(SAMPLE_USERS, '', 'online').length, 1);
  assert.equal(filterAdminUsers(SAMPLE_USERS, '', 'offline').length, 1);
  assert.equal(filterAdminUsers(SAMPLE_USERS, '', 'admin').length, 1);
  assert.equal(filterAdminUsers(SAMPLE_USERS, '', 'suspended').length, 0);
});

test('formatAdminLastSeen formats online and relative times in id/en', () => {
  const now = new Date('2026-12-25T13:00:00.000Z').getTime();
  assert.equal(formatAdminLastSeen('2026-12-25T12:50:00.000Z', true, 'id', now), 'Online sekarang');
  assert.equal(formatAdminLastSeen('2026-12-25T12:50:00.000Z', true, 'en', now), 'Online now');
  assert.equal(formatAdminLastSeen('2026-12-25T12:50:00.000Z', false, 'id', now), '10 mnt lalu');
  assert.equal(formatAdminLastSeen('2026-12-25T12:50:00.000Z', false, 'en', now), '10m ago');
});

test('validateAdminUserPatch validates clean edits and rejects bad inputs', () => {
  const ok = validateAdminUserPatch({
    displayName: 'Budi Santoso',
    username: '@budi.s',
    email: 'budi@example.com',
    phoneNumber: '+628123456789',
    about: 'Halo dunia',
    role: 'moderator',
    isVerified: true,
    isSuspended: false,
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.data.username, 'budi.s');
    assert.equal(ok.data.role, 'moderator');
  }

  assert.equal(validateAdminUserPatch({ displayName: '   ' }).ok, false);
  assert.equal(validateAdminUserPatch({ role: 'root' }).ok, false);
  assert.equal(validateAdminUserPatch({ avatarUrl: 'javascript:alert(1)' }).ok, false);
  assert.equal(validateAdminUserPatch({ email: 'not-an-email' }).ok, false);
});
