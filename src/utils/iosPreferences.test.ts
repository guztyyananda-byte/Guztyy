import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countMessageStats,
  getAccentPreset,
  getIosBubbleShapeClass,
  getIosFontClass,
  getIosWallpaperClasses,
} from './iosPreferences';

test('getAccentPreset falls back to iPhone blue for unknown keys', () => {
  assert.equal(getAccentPreset('unknown').key, 'blue');
  assert.equal(getAccentPreset('unknown').hex, '#007AFF');
  assert.equal(getAccentPreset('pink').hex, '#FF2D55');
});

test('getIosBubbleShapeClass gives clustered iOS corners for outgoing and incoming bubbles', () => {
  const mineLast = getIosBubbleShapeClass('ios', true, true, true);
  assert.match(mineLast, /rounded-br-\[6px\]/);
  const otherMiddle = getIosBubbleShapeClass('ios', false, false, false);
  assert.match(otherMiddle, /rounded-tl-\[7px\]/);
  assert.match(otherMiddle, /rounded-bl-\[7px\]/);
  assert.equal(getIosBubbleShapeClass('rounded', true, true, true), 'rounded-[22px] px-4 py-2.5');
});

test('getIosFontClass and getIosWallpaperClasses handle all presets cleanly', () => {
  assert.match(getIosFontClass('xlarge'), /18px/);
  assert.match(getIosFontClass('small'), /13px/);
  assert.match(getIosWallpaperClasses('sky'), /from-\[#EAF4FF\]/);
  assert.match(getIosWallpaperClasses('midnight'), /dark:bg-\[#000000\]/);
});

test('countMessageStats counts words and characters accurately', () => {
  assert.deepEqual(countMessageStats(''), { words: 0, chars: 0 });
  assert.deepEqual(countMessageStats('Halo   semua apa kabar'), { words: 4, chars: 22 });
});
