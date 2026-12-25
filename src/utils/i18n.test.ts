import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LANGUAGE_OPTIONS,
  TRANSLATIONS,
  isValidLanguage,
  translate,
} from './i18n';

test('LANGUAGE_OPTIONS exposes Bahasa Indonesia and English', () => {
  assert.deepEqual(
    LANGUAGE_OPTIONS.map((o) => o.key),
    ['id', 'en'],
  );
});

test('isValidLanguage accepts only id and en', () => {
  assert.equal(isValidLanguage('id'), true);
  assert.equal(isValidLanguage('en'), true);
  assert.equal(isValidLanguage('fr'), false);
  assert.equal(isValidLanguage(null), false);
});

test('translate returns matching Indonesian and English strings', () => {
  assert.equal(translate('id', 'nav.settings'), 'Pengaturan');
  assert.equal(translate('en', 'nav.settings'), 'Settings');
  assert.equal(translate('id', 'settings.languageTitle'), 'Bahasa Aplikasi');
  assert.equal(translate('en', 'settings.languageTitle'), 'App Language');
});

test('English and Indonesian translation dictionaries have full key parity', () => {
  const idKeys = Object.keys(TRANSLATIONS.id).sort();
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  assert.deepEqual(enKeys, idKeys);
});
