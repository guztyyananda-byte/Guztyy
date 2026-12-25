import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildYouTubeEmbedUrl,
  formatDistanceId,
  haversineDistanceKm,
  isValidLatLng,
  parseYouTubeVideoId,
} from './locationShorts.ts';

test('haversineDistanceKm computes realistic Indonesian city distance', () => {
  // Jakarta Monas (-6.1754, 106.8272) to Bandung (-6.9175, 107.6191) ~ 120 km
  const km = haversineDistanceKm(-6.1754, 106.8272, -6.9175, 107.6191);
  assert.ok(km > 110 && km < 130, `expected ~120km, got ${km}`);
  assert.equal(haversineDistanceKm(-6.2, 106.8, -6.2, 106.8), 0);
});

test('formatDistanceId formats meters and kilometers in Indonesian style', () => {
  assert.equal(formatDistanceId(0.12), '120 m');
  assert.equal(formatDistanceId(2.44), '2,4 km');
  assert.equal(formatDistanceId(18.7), '19 km');
  assert.equal(formatDistanceId(-1), '-');
});

test('isValidLatLng enforces geographic bounds', () => {
  assert.equal(isValidLatLng(-6.2, 106.8), true);
  assert.equal(isValidLatLng(91, 106.8), false);
  assert.equal(isValidLatLng(-6.2, 181), false);
  assert.equal(isValidLatLng(Number.NaN, 106.8), false);
});

test('parseYouTubeVideoId extracts ID from Shorts, watch, youtu.be, and embed URLs', () => {
  assert.equal(parseYouTubeVideoId('https://www.youtube.com/shorts/LXb3EKWsInQ'), 'LXb3EKWsInQ');
  assert.equal(parseYouTubeVideoId('https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=10s'), 'aqz-KE-bpKQ');
  assert.equal(parseYouTubeVideoId('https://youtu.be/eRsGyueVLvQ'), 'eRsGyueVLvQ');
  assert.equal(parseYouTubeVideoId('https://www.youtube.com/embed/jNQXAC9IVRw'), 'jNQXAC9IVRw');
  assert.equal(parseYouTubeVideoId('BHACKCNDMW8'), 'BHACKCNDMW8');
  assert.equal(parseYouTubeVideoId('https://example.com/not-youtube'), null);
});

test('buildYouTubeEmbedUrl produces safe youtube.com embed URL', () => {
  const url = buildYouTubeEmbedUrl('LXb3EKWsInQ', true);
  assert.ok(url.startsWith('https://www.youtube.com/embed/LXb3EKWsInQ?'));
  assert.ok(url.includes('autoplay=1'));
  assert.equal(buildYouTubeEmbedUrl('bad-id'), '');
});
