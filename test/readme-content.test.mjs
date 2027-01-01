import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findBannedMetadataTerm, findBannedTerm } from '../scripts/lib/banned.mjs';

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');

test('README contains none of the banned terms', () => {
  assert.equal(findBannedTerm(readme), null);
});

test('the banned-term checker works without naming the terms', () => {
  assert.equal(findBannedTerm('my CGPA is 9.72'), null);
  assert.equal(findBannedTerm('my CGPA is 9.79'), '9.79');
  assert.equal(findBannedMetadataTerm('my CGPA is 9.79'), null, 'metadata ignores README-only terms');
});

test('README does not expose the phone number', () => {
  assert.doesNotMatch(readme, /9882715895/);
});

test('README contains the required facts', () => {
  for (const fact of ['9.72', 'Optum', 'Bangalore, KA', 'VIT Vellore']) {
    assert.ok(readme.includes(fact), `README should mention "${fact}"`);
  }
});

test('README has no third-party stats servers left over', () => {
  for (const host of [
    'github-readme-stats.vercel.app',
    'readme-typing-svg',
    'streak-stats.demolab.com',
    'github-readme-activity-graph',
    'komarev.com',
  ]) {
    assert.ok(!readme.includes(host), `README should not use ${host}`);
  }
});

test('every section marker appears exactly once and in order', () => {
  const names = [...readme.matchAll(/<!-- ([A-Z]+):START -->/g)].map((m) => m[1]);
  assert.ok(names.length > 0, 'expected at least one marker');
  for (const name of names) {
    const start = readme.split(`<!-- ${name}:START -->`).length - 1;
    const end = readme.split(`<!-- ${name}:END -->`).length - 1;
    assert.equal(start, 1, `${name}:START should appear once`);
    assert.equal(end, 1, `${name}:END should appear once`);
    assert.ok(
      readme.indexOf(`<!-- ${name}:START -->`) < readme.indexOf(`<!-- ${name}:END -->`),
      `${name}:START should come before ${name}:END`,
    );
  }
  const ends = [...readme.matchAll(/<!-- ([A-Z]+):END -->/g)].map((m) => m[1]);
  assert.deepEqual([...ends].sort(), [...names].sort(), 'every END needs a START');
});

test('the sealed letter sits between the highlights and the experience, in both themes', () => {
  const envelope = 'https://idwckeqabwfoebvkqorn.supabase.co/functions/v1/envelope';
  const section = readme.indexOf('## A letter is waiting for you');
  assert.ok(section > readme.indexOf('</details>'), 'after the certificates');
  assert.ok(section < readme.indexOf('## Experience'), 'before the experience');
  assert.ok(readme.includes(`${envelope}?theme=dark`));
  assert.ok(readme.includes(`${envelope}?theme=light`));
  assert.ok(readme.includes('href="https://the-sealed-letter.vercel.app"'));
});
