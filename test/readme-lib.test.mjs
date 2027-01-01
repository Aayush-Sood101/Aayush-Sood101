import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeBlock, readSection, replaceSection } from '../scripts/lib/readme.mjs';

const doc = 'intro\n<!-- A:START -->\nold\n<!-- A:END -->\noutro\n';

test('replaceSection swaps only the content between the markers', () => {
  const out = replaceSection(doc, 'A', 'new');
  assert.equal(out, 'intro\n<!-- A:START -->\nnew\n<!-- A:END -->\noutro\n');
  assert.equal(readSection(out, 'A'), 'new');
});

test('replaceSection is idempotent', () => {
  const once = replaceSection(doc, 'A', 'new');
  assert.equal(replaceSection(once, 'A', 'new'), once);
});

test('replaceSection handles empty content', () => {
  assert.equal(replaceSection(doc, 'A', ''), 'intro\n<!-- A:START -->\n<!-- A:END -->\noutro\n');
});

test('replaceSection throws on missing, duplicate or reversed markers', () => {
  assert.throws(() => replaceSection(doc, 'B', 'x'), /exactly one/);
  assert.throws(() => replaceSection(doc + doc, 'A', 'x'), /exactly one/);
  assert.throws(
    () => replaceSection('<!-- A:END -->\n<!-- A:START -->', 'A', 'x'),
    /END comes before START/,
  );
  assert.throws(() => replaceSection(doc, 'a b', 'x'), /Invalid section name/);
});

test('replaceSection does not interpret $ patterns in the content', () => {
  const out = replaceSection(doc, 'A', "$& $1 $$ $'");
  assert.equal(readSection(out, 'A'), "$& $1 $$ $'");
});

test('codeBlock uses a fence longer than any backtick run inside', () => {
  assert.equal(codeBlock('x', 'json'), '```json\nx\n```');
  assert.equal(codeBlock('a ```` b'), '`````\na ```` b\n`````');
});
