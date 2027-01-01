import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TOPIC, validateEntry } from '../scripts/repo-metadata.mjs';

const plan = JSON.parse(readFileSync(new URL('../repo-metadata/descriptions.json', import.meta.url), 'utf8'));

test('every planned entry passes validation', () => {
  const problems = plan.repos.flatMap((e) => validateEntry(e).map((p) => `${e.name}: ${p}`));
  assert.deepEqual(problems, []);
});

test('repo names are unique', () => {
  const names = plan.repos.map((r) => r.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
});

test('validateEntry catches long, unsourced, badly tagged or banned entries', () => {
  assert.ok(TOPIC.test('nextjs') && !TOPIC.test('Next.js'));
  const bad = validateEntry({
    name: 'x',
    description: 'a'.repeat(161),
    source: null,
    topics: ['Bad Topic', 'a', 'b', 'c', 'd', 'e', 'f'],
    homepage: 'http://insecure.example',
  });
  for (const expected of ['over 160', 'without a source', 'bad topic', 'more than 6', 'https']) {
    assert.ok(bad.some((p) => p.includes(expected)), `expected a "${expected}" problem`);
  }
  assert.deepEqual(validateEntry({ name: 'x', description: 'A fine repo', source: 'README', topics: ['nodejs'] }), []);
});
