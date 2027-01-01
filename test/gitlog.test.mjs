import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_LINE, renderGitLog, shortHash } from '../scripts/lib/gitlog.mjs';
import { findBannedTerm } from '../scripts/lib/banned.mjs';

const timeline = JSON.parse(
  readFileSync(new URL('../profile/timeline.json', import.meta.url), 'utf8'),
);

test('hashes are the first 7 hex chars of the SHA-1 of the message', () => {
  assert.equal(shortHash('hello'), 'aaf4c61');
  assert.equal(shortHash('hello'), shortHash('hello'));
});

test('the log is newest first and starts with the prompt line', () => {
  const lines = renderGitLog(timeline.entries).split('\n');
  assert.equal(lines[0], '$ git log --graph --oneline aayush');
  const last = timeline.entries.at(-1);
  assert.ok(lines[1].includes(last.message));
  assert.ok(lines.at(-1).includes(timeline.entries[0].message));
});

test('every line fits in 72 columns so it reads on mobile', () => {
  for (const line of renderGitLog(timeline.entries).split('\n')) {
    assert.ok([...line].length <= MAX_LINE, `too long (${[...line].length}): ${line}`);
  }
});

test('the Optum branch is drawn as a merged side branch', () => {
  const out = renderGitLog(timeline.entries);
  assert.match(out, /^\*   \w{7} Aug 2026 \(HEAD -> main\) merge: optum/m);
  assert.match(out, /^\|\\\n\| \* /m);
  assert.match(out, /^\| \* \w{7} Jun 2026 feat\(optum\)/m);
  assert.match(out, /^\|\/$/m);
});

test('branch rules are enforced', () => {
  assert.throws(() => renderGitLog([]), /empty/);
  assert.throws(() => renderGitLog([{ when: null }]), /needs a message/);
  assert.throws(
    () => renderGitLog([{ message: 'a', branch: 'x' }, { message: 'b' }]),
    /followed by its merge/,
  );
  assert.throws(() => renderGitLog([{ message: 'a' }, { message: 'm', merge: 'x' }]), /no commits/);
});

test('entries in the timeline stay in order and mention nothing banned', () => {
  const text = JSON.stringify(timeline);
  assert.equal(findBannedTerm(text), null);
  const messages = timeline.entries.map((e) => e.message);
  assert.equal(new Set(messages).size, messages.length, 'messages must be unique (hashes too)');
  assert.ok(messages[0].startsWith('init:'), 'root commit first');
});
