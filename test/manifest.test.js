// Keep gladys-assistant-integration.json and the code in sync.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ACTIONS } from '../src/actions.js';
import { DEFAULT_CONFIG, GRANULARITY, MAX_HISTORY_DAYS } from '../src/config.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const field = (key) => manifest.config_schema.find((f) => f.key === key);

test('every manifest action has a handler, and every handler an action', () => {
  assert.deepEqual(manifest.actions.map((a) => a.key).sort(), Object.keys(ACTIONS).sort());
});

test('the config defaults match the manifest', () => {
  for (const item of manifest.config_schema) {
    if (item.default !== undefined) {
      assert.equal(DEFAULT_CONFIG[item.key], item.default, `default of ${item.key}`);
    }
  }
  assert.deepEqual(
    field('granularity').options.map((o) => o.value),
    Object.values(GRANULARITY),
  );
  assert.equal(field('history_days').max, MAX_HISTORY_DAYS);
});

test('versions agree', () => {
  assert.equal(manifest.version, pkg.version);
  assert.ok(manifest.docker_image.endsWith(`:${manifest.version}`));
});

test('texts are bilingual, catalog description 10-100 characters', () => {
  for (const lang of ['en', 'fr']) {
    const length = manifest.description[lang].length;
    assert.ok(length >= 10 && length <= 100, `description.${lang} is ${length} characters`);
  }
  const texts = [
    ...manifest.config_schema.flatMap((f) => [f.label, f.description, f.placeholder]),
    ...manifest.actions.map((a) => a.label),
  ].filter(Boolean);
  for (const text of texts) {
    assert.equal(typeof text.en, 'string');
    assert.equal(typeof text.fr, 'string');
  }
});

test('the token is a secret field', () => {
  assert.equal(field('token').type, 'secret');
});
