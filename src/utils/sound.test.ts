import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SOUND_CATEGORIES,
  SOUND_TONE_OPTIONS,
  filterSoundTones,
  getSoundToneOption,
  isValidSoundTone,
} from './sound';

test('SOUND_TONE_OPTIONS has 10 unique iOS notification tones', () => {
  assert.equal(SOUND_TONE_OPTIONS.length, 10);
  const keys = new Set(SOUND_TONE_OPTIONS.map((t) => t.key));
  assert.equal(keys.size, SOUND_TONE_OPTIONS.length);
});

test('isValidSoundTone accepts all defined tones and rejects unknown ones', () => {
  for (const opt of SOUND_TONE_OPTIONS) {
    assert.equal(isValidSoundTone(opt.key), true);
  }
  assert.equal(isValidSoundTone('unknown_tone'), false);
  assert.equal(isValidSoundTone(null), false);
});

test('filterSoundTones filters by category accurately', () => {
  assert.equal(filterSoundTones('Semua').length, SOUND_TONE_OPTIONS.length);
  for (const cat of SOUND_CATEGORIES) {
    if (cat === 'Semua') continue;
    const items = filterSoundTones(cat);
    assert.ok(items.length > 0, `Category ${cat} should have at least 1 tone`);
    assert.ok(items.every((item) => item.category === cat));
  }
});

test('getSoundToneOption returns matching option', () => {
  assert.equal(getSoundToneOption('aurora').label, 'Aurora');
  assert.equal(getSoundToneOption('droplet').category, 'Alami');
});
