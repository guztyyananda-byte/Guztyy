import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAudioConstraints,
  filterAndNormalizeDevices,
  getDeviceLabelById,
  parseRtcUid,
  resolvePreferredDeviceId,
} from './audioDevices.ts';

test('filterAndNormalizeDevices separates audio inputs and outputs with fallbacks', () => {
  const result = filterAndNormalizeDevices([
    { deviceId: 'default', label: '', kind: 'audioinput' },
    { deviceId: 'mic-1', label: 'USB Podcast Mic', kind: 'audioinput' },
    { deviceId: 'mic-1', label: 'Duplicate Mic', kind: 'audioinput' },
    { deviceId: 'cam-1', label: 'HD Webcam', kind: 'videoinput' },
    { deviceId: 'spk-1', label: '', kind: 'audiooutput' },
    { deviceId: 'spk-2', label: 'Studio Headphones', kind: 'audiooutput' },
  ]);

  assert.equal(result.microphones.length, 2);
  assert.equal(result.microphones[0].label, 'Mikrofon Bawaan Sistem');
  assert.equal(result.microphones[1].label, 'USB Podcast Mic');

  assert.equal(result.speakers.length, 2);
  assert.equal(result.speakers[0].label, 'Speaker 1');
  assert.equal(result.speakers[1].label, 'Studio Headphones');
});

test('resolvePreferredDeviceId keeps valid preference or falls back cleanly', () => {
  const options = [
    { deviceId: 'default', label: 'Default', kind: 'audioinput' as const },
    { deviceId: 'mic-2', label: 'Mic 2', kind: 'audioinput' as const },
  ];

  assert.equal(resolvePreferredDeviceId(options, 'mic-2'), 'mic-2');
  assert.equal(resolvePreferredDeviceId(options, 'removed-id'), 'default');
  assert.equal(resolvePreferredDeviceId([], 'mic-2'), '');
  assert.equal(
    resolvePreferredDeviceId([{ deviceId: 'mic-9', label: 'Mic 9', kind: 'audioinput' }], 'other'),
    'mic-9',
  );
});

test('buildAudioConstraints sets ideal deviceId when provided', () => {
  assert.deepEqual(buildAudioConstraints(''), {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  });
  assert.deepEqual(buildAudioConstraints('mic-abc'), {
    deviceId: { ideal: 'mic-abc' },
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  });
});

test('parseRtcUid validates Agora numeric UID ranges', () => {
  assert.equal(parseRtcUid(''), null);
  assert.equal(parseRtcUid('  '), null);
  assert.equal(parseRtcUid('1001'), 1001);
  assert.equal(parseRtcUid('4294967295'), 4294967295);
  assert.equal(Number.isNaN(parseRtcUid('0')), true);
  assert.equal(Number.isNaN(parseRtcUid('abc')), true);
  assert.equal(Number.isNaN(parseRtcUid('4294967296')), true);
});

test('getDeviceLabelById returns matching label or fallback', () => {
  const list = [{ deviceId: 'spk-1', label: 'Headset Pro', kind: 'audiooutput' as const }];
  assert.equal(getDeviceLabelById(list, 'spk-1', 'Bawaan'), 'Headset Pro');
  assert.equal(getDeviceLabelById(list, 'missing', 'Bawaan'), 'Bawaan');
  assert.equal(getDeviceLabelById(list, '', 'Bawaan'), 'Bawaan');
});
