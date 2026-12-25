import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDmKey,
  formatDateHeading,
  formatFileSize,
  formatTypingIndicator,
  getInitials,
  getReadReceiptInfo,
  groupMessagesForDisplay,
  isAllowedAttachmentMime,
  isImageMime,
  isMessageReadByOthers,
  isValidPhoneNumber,
  maskPhoneNumber,
  normalizePhoneNumber,
  reconcileIncomingMessage,
  slugifyRoomName,
  toggleReactionSummary,
  type ChatMessage,
} from './chatLogic';

const alice = {
  id: 1,
  uid: 'u-alice',
  displayName: 'Alya Putri',
  avatarUrl: null,
  authProvider: 'google',
};

const budi = {
  id: 2,
  uid: 'u-budi',
  displayName: 'Budi Santoso',
  avatarUrl: null,
  authProvider: 'phone',
};

test('normalizePhoneNumber handles Indonesian and E.164 formats', () => {
  assert.equal(normalizePhoneNumber('0812-3456-7890'), '+6281234567890');
  assert.equal(normalizePhoneNumber('+62 812 3456 7890'), '+6281234567890');
  assert.equal(normalizePhoneNumber('6281234567890'), '+6281234567890');
  assert.equal(normalizePhoneNumber('81234567890'), '+6281234567890');
  assert.equal(normalizePhoneNumber('0065 8123 4567'), '+6581234567');
  assert.equal(normalizePhoneNumber(''), '');
});

test('isValidPhoneNumber validates length and format', () => {
  assert.equal(isValidPhoneNumber('081234567890'), true);
  assert.equal(isValidPhoneNumber('+14155550199'), true);
  assert.equal(isValidPhoneNumber('1234'), false);
  assert.equal(isValidPhoneNumber('abc'), false);
});

test('maskPhoneNumber hides middle digits safely', () => {
  assert.equal(maskPhoneNumber('+6281234567890'), '+62812 •••• 7890');
});

test('slugifyRoomName generates clean URL-safe slugs', () => {
  assert.equal(slugifyRoomName('Tim Produk & Desain!'), 'tim-produk-desain');
  assert.equal(slugifyRoomName('   '), 'ruang');
});

test('getInitials handles single and multi-word names', () => {
  assert.equal(getInitials('Alya Putri'), 'AP');
  assert.equal(getInitials('Budi'), 'BU');
  assert.equal(getInitials(''), 'P');
});

test('formatTypingIndicator formats Indonesian labels accurately', () => {
  assert.equal(formatTypingIndicator([]), '');
  assert.equal(formatTypingIndicator([{ id: 1, displayName: 'Alya' }]), 'Alya sedang mengetik...');
  assert.equal(
    formatTypingIndicator([
      { id: 1, displayName: 'Alya' },
      { id: 2, displayName: 'Budi' },
    ]),
    'Alya dan Budi sedang mengetik...',
  );
  assert.equal(
    formatTypingIndicator([
      { id: 1, displayName: 'Alya' },
      { id: 2, displayName: 'Budi' },
      { id: 3, displayName: 'Citra' },
      { id: 4, displayName: 'Deni' },
    ]),
    'Alya, Budi, dan 2 lainnya sedang mengetik...',
  );
});

test('reconcileIncomingMessage prevents duplicates and replaces optimistic messages', () => {
  const pending: ChatMessage = {
    id: -1,
    roomId: 10,
    body: 'Halo semua',
    clientTempId: 'temp-123',
    createdAt: '2026-12-21T08:00:00.000Z',
    sender: alice,
    pending: true,
  };
  const confirmed: ChatMessage = {
    id: 42,
    roomId: 10,
    body: 'Halo semua',
    clientTempId: 'temp-123',
    createdAt: '2026-12-21T08:00:01.000Z',
    sender: alice,
  };

  const afterConfirm = reconcileIncomingMessage([pending], confirmed);
  assert.equal(afterConfirm.length, 1);
  assert.equal(afterConfirm[0].id, 42);
  assert.equal(afterConfirm[0].pending, false);

  const afterDuplicate = reconcileIncomingMessage(afterConfirm, confirmed);
  assert.equal(afterDuplicate.length, 1);
});

test('groupMessagesForDisplay groups by date and consecutive sender within 5 minutes', () => {
  const msgs: ChatMessage[] = [
    {
      id: 1,
      roomId: 1,
      body: 'Pagi!',
      clientTempId: null,
      createdAt: '2026-12-20T09:00:00.000Z',
      sender: alice,
    },
    {
      id: 2,
      roomId: 1,
      body: 'Ada update terbaru?',
      clientTempId: null,
      createdAt: '2026-12-20T09:02:00.000Z',
      sender: alice,
    },
    {
      id: 3,
      roomId: 1,
      body: 'Siap, segera saya kirim.',
      clientTempId: null,
      createdAt: '2026-12-20T09:03:00.000Z',
      sender: budi,
    },
    {
      id: 4,
      roomId: 1,
      body: 'Selamat pagi kembali',
      clientTempId: null,
      createdAt: '2026-12-21T08:00:00.000Z',
      sender: budi,
    },
  ];
  const now = new Date('2026-12-21T10:00:00.000Z');
  const groups = groupMessagesForDisplay(msgs, now);

  assert.equal(groups.length, 2);
  assert.equal(groups[0].dateLabel, formatDateHeading('2026-12-20T09:00:00.000Z', now));
  assert.equal(groups[0].clusters.length, 2);
  assert.equal(groups[0].clusters[0].messages.length, 2);
  assert.equal(groups[1].dateLabel, 'Hari Ini');
  assert.equal(groups[1].clusters.length, 1);
});

test('buildDmKey is deterministic regardless of argument order', () => {
  assert.equal(buildDmKey(5, 2), '2-5');
  assert.equal(buildDmKey(2, 5), '2-5');
});

test('isAllowedAttachmentMime rejects SVG/HTML and allows safe images and docs', () => {
  assert.equal(isAllowedAttachmentMime('image/png'), true);
  assert.equal(isAllowedAttachmentMime('application/pdf'), true);
  assert.equal(isAllowedAttachmentMime('image/svg+xml'), false);
  assert.equal(isAllowedAttachmentMime('text/html'), false);
  assert.equal(isImageMime('image/webp'), true);
  assert.equal(isImageMime('application/pdf'), false);
});

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(1.5 * 1024 * 1024), '1.5 MB');
});

test('isMessageReadByOthers checks other members lastReadAt', () => {
  const members = [
    { id: 1, lastReadAt: '2026-12-21T10:05:00.000Z' },
    { id: 2, lastReadAt: '2026-12-21T10:01:00.000Z' },
  ];
  assert.equal(isMessageReadByOthers('2026-12-21T10:00:00.000Z', 1, members), true);
  assert.equal(isMessageReadByOthers('2026-12-21T10:02:00.000Z', 1, members), false);
});

test('toggleReactionSummary adds, increments, and removes user reactions cleanly', () => {
  const step1 = toggleReactionSummary([], '👍', 1);
  assert.deepEqual(step1, [{ emoji: '👍', count: 1, userIds: [1] }]);

  const step2 = toggleReactionSummary(step1, '👍', 2);
  assert.deepEqual(step2, [{ emoji: '👍', count: 2, userIds: [1, 2] }]);

  const step3 = toggleReactionSummary(step2, '👍', 1);
  assert.deepEqual(step3, [{ emoji: '👍', count: 1, userIds: [2] }]);

  const step4 = toggleReactionSummary(step3, '👍', 2);
  assert.deepEqual(step4, []);
});

test('getReadReceiptInfo returns sending, failed, sent, and sorted reader summaries', () => {
  const members = [
    { id: 1, displayName: 'Alya Putri', lastReadAt: '2026-12-21T10:10:00.000Z' },
    { id: 2, displayName: 'Citra Dewi', lastReadAt: '2026-12-21T10:05:00.000Z' },
    { id: 3, displayName: 'Budi Santoso', lastReadAt: '2026-12-21T10:06:00.000Z' },
    { id: 4, displayName: 'Deni Wijaya', lastReadAt: '2026-12-21T10:07:00.000Z' },
  ];

  assert.equal(
    getReadReceiptInfo({ id: -1, createdAt: '2026-12-21T10:00:00.000Z', pending: true }, 1, members).status,
    'sending',
  );
  assert.equal(
    getReadReceiptInfo({ id: -2, createdAt: '2026-12-21T10:00:00.000Z', failed: true }, 1, members).status,
    'failed',
  );
  assert.equal(
    getReadReceiptInfo({ id: 10, createdAt: '2026-12-21T10:08:00.000Z' }, 1, members).status,
    'sent',
  );

  const oneReader = getReadReceiptInfo({ id: 11, createdAt: '2026-12-21T10:06:30.000Z' }, 1, members);
  assert.equal(oneReader.status, 'read');
  assert.equal(oneReader.summary, 'Dibaca oleh Deni Wijaya');

  const twoReaders = getReadReceiptInfo({ id: 12, createdAt: '2026-12-21T10:05:30.000Z' }, 1, members);
  assert.equal(twoReaders.readers.map((r) => r.displayName).join(','), 'Budi Santoso,Deni Wijaya');
  assert.equal(twoReaders.summary, 'Dibaca oleh Budi Santoso & Deni Wijaya');

  const threeReaders = getReadReceiptInfo({ id: 13, createdAt: '2026-12-21T10:00:00.000Z' }, 1, members);
  assert.equal(threeReaders.readers.length, 3);
  assert.equal(threeReaders.summary, 'Dibaca oleh Budi Santoso & 2 lainnya');
});

test('audio and video MIME helpers handle codec suffixes', async () => {
  const { isAudioMime, isVideoMime } = await import('./chatLogic');
  assert.equal(isAllowedAttachmentMime('audio/webm;codecs=opus'), true);
  assert.equal(isAudioMime('audio/webm;codecs=opus'), true);
  assert.equal(isAudioMime('audio/mpeg'), true);
  assert.equal(isAudioMime('image/png'), false);
  assert.equal(isVideoMime('video/mp4'), true);
  assert.equal(isVideoMime('video/webm'), true);
  assert.equal(isVideoMime('application/pdf'), false);
});

test('parseFormattedLines safely parses WhatsApp formatting and links', async () => {
  const { parseFormattedLines } = await import('./chatLogic');
  const lines = parseFormattedLines(
    'Halo *dunia* _miring_ ~coret~ `kode` https://obrol.id.\n> Kutipan penting\n- Item satu',
  );
  assert.equal(lines.length, 3);
  assert.equal(lines[0].kind, 'normal');
  assert.ok(lines[0].tokens.some((t) => t.type === 'bold' && t.value === 'dunia'));
  assert.ok(lines[0].tokens.some((t) => t.type === 'italic' && t.value === 'miring'));
  assert.ok(lines[0].tokens.some((t) => t.type === 'strike' && t.value === 'coret'));
  assert.ok(lines[0].tokens.some((t) => t.type === 'code' && t.value === 'kode'));
  assert.ok(lines[0].tokens.some((t) => t.type === 'link' && t.href === 'https://obrol.id'));
  assert.equal(lines[1].kind, 'quote');
  assert.equal(lines[2].kind, 'bullet');
});

test('formatCallDuration, isMessageExpired, and formatRemainingTime work accurately', async () => {
  const { formatCallDuration, isMessageExpired, formatRemainingTime } = await import('./chatLogic');
  assert.equal(formatCallDuration(0), '0:00');
  assert.equal(formatCallDuration(65), '1:05');
  assert.equal(formatCallDuration(3661), '1:01:01');

  const now = new Date('2026-12-21T10:00:00.000Z');
  assert.equal(isMessageExpired('2026-12-21T09:59:59.000Z', now), true);
  assert.equal(isMessageExpired('2026-12-21T10:05:00.000Z', now), false);
  assert.equal(isMessageExpired(null, now), false);
  assert.equal(formatRemainingTime('2026-12-21T10:25:00.000Z', now), '25 mnt lagi');
  assert.equal(formatRemainingTime('2026-12-21T15:00:00.000Z', now), '5 jam lagi');
});


test('audio and video MIME helpers handle codec suffixes', async () => {
  const { isAudioMime, isVideoMime } = await import('./chatLogic');
  assert.equal(isAllowedAttachmentMime('audio/webm;codecs=opus'), true);
  assert.equal(isAudioMime('audio/webm;codecs=opus'), true);
  assert.equal(isAudioMime('audio/mpeg'), true);
  assert.equal(isAudioMime('image/png'), false);
  assert.equal(isVideoMime('video/mp4'), true);
  assert.equal(isVideoMime('video/webm'), true);
  assert.equal(isVideoMime('application/pdf'), false);
});

test('parseFormattedLines safely parses WhatsApp formatting and links', async () => {
  const { parseFormattedLines } = await import('./chatLogic');
  const lines = parseFormattedLines(
    'Halo *dunia* _miring_ ~coret~ `kode` https://obrol.id.\n> Kutipan penting\n- Item satu',
  );
  assert.equal(lines.length, 3);
  assert.equal(lines[0].kind, 'normal');
  assert.ok(lines[0].tokens.some((t) => t.type === 'bold' && t.value === 'dunia'));
  assert.ok(lines[0].tokens.some((t) => t.type === 'italic' && t.value === 'miring'));
  assert.ok(lines[0].tokens.some((t) => t.type === 'strike' && t.value === 'coret'));
  assert.ok(lines[0].tokens.some((t) => t.type === 'code' && t.value === 'kode'));
  assert.ok(lines[0].tokens.some((t) => t.type === 'link' && t.href === 'https://obrol.id'));
  assert.equal(lines[1].kind, 'quote');
  assert.equal(lines[2].kind, 'bullet');
});

test('formatCallDuration, isMessageExpired, and formatRemainingTime work accurately', async () => {
  const { formatCallDuration, isMessageExpired, formatRemainingTime } = await import('./chatLogic');
  assert.equal(formatCallDuration(0), '0:00');
  assert.equal(formatCallDuration(65), '1:05');
  assert.equal(formatCallDuration(3661), '1:01:01');

  const now = new Date('2026-12-21T10:00:00.000Z');
  assert.equal(isMessageExpired('2026-12-21T09:59:59.000Z', now), true);
  assert.equal(isMessageExpired('2026-12-21T10:05:00.000Z', now), false);
  assert.equal(isMessageExpired(null, now), false);
  assert.equal(formatRemainingTime('2026-12-21T10:25:00.000Z', now), '25 mnt lagi');
  assert.equal(formatRemainingTime('2026-12-21T15:00:00.000Z', now), '5 jam lagi');
});

