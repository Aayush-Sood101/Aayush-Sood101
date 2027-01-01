import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XMLValidator } from 'fast-xml-parser';
import { describeTiles, renderScoreboard } from '../scripts/lib/scoreboard.mjs';
import { escapeXml, monthYear, seededRandom } from '../scripts/lib/svg.mjs';

const weeks = Array.from({ length: 53 }, (_, i) => ({ start: '2026-01-04', count: i }));
const full = {
  generatedAt: '2027-01-01T01:30:00.000Z',
  sources: {
    github: { status: 'ok', fetchedAt: 'x', data: { contributions: { total: 258, weeks }, publicRepos: 44, stars: 5 } },
    leetcode: { status: 'ok', fetchedAt: 'x', data: { solved: 534, easy: 303, medium: 218, hard: 13, submissions: 1883 } },
    codechef: { status: 'manual', fetchedAt: null, data: { bestRank: 1004, contest: 'Starters 174', contestDate: '2025-02' } },
    codeforces: { status: 'ok', fetchedAt: 'x', data: { solved: 84 } },
  },
};

test('escapeXml escapes every XML special character', () => {
  assert.equal(escapeXml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;');
});

test('helpers format dates and produce repeatable random numbers', () => {
  assert.equal(monthYear('2025-02'), 'Feb 2025');
  assert.equal(monthYear('2026-08-07T00:00:00Z'), 'Aug 2026');
  const a = seededRandom(7);
  const b = seededRandom(7);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});

test('tiles show the live numbers', () => {
  const [gh, lc, cc, cf] = describeTiles(full);
  assert.equal(gh.value, '258');
  assert.equal(gh.extra, '44 public repos · 5 stars');
  assert.equal(lc.value, '534');
  assert.deepEqual(lc.split, { easy: 303, medium: 218, hard: 13 });
  assert.equal(cc.value, '#1,004');
  assert.equal(cc.caption, 'global rank');
  assert.equal(cc.extra, 'Starters 174 · Feb 2025');
  assert.equal(cf.value, '84');
});

test('a live CodeChef rating replaces the manual rank', () => {
  const stats = structuredClone(full);
  stats.sources.codechef = { status: 'ok', fetchedAt: 'x', data: { rating: 1550, highest: 1612, stars: 2 } };
  const cc = describeTiles(stats)[2];
  assert.equal(cc.value, '1,550');
  assert.equal(cc.caption, 'rating');
  assert.equal(cc.extra, 'highest 1,612 · 2★');
});

test('missing sources render a dash, stale ones show their date', () => {
  const stats = structuredClone(full);
  stats.sources.codeforces = { status: 'missing', fetchedAt: null, data: null };
  stats.sources.leetcode.status = 'stale';
  stats.sources.leetcode.fetchedAt = '2026-12-30T01:30:00.000Z';
  const svg = renderScoreboard(stats, 'dark');
  assert.match(svg, />—</);
  assert.match(svg, /unavailable right now/);
  assert.match(svg, /as of 30 Dec/);
});

test('both themes are well-formed XML with no external resources', () => {
  for (const theme of ['light', 'dark']) {
    const svg = renderScoreboard(full, theme);
    assert.equal(XMLValidator.validate(svg), true, `${theme} SVG is not valid XML`);
    assert.doesNotMatch(svg, /<script|href=|@import|url\((?!#)/i);
    assert.ok(svg.length < 20_000);
  }
  assert.throws(() => renderScoreboard(full, 'sepia'), /Unknown theme/);
});

test('hostile strings from data files are escaped', () => {
  const stats = structuredClone(full);
  stats.sources.codechef.data.contest = '</text><script>alert(1)</script>';
  const svg = renderScoreboard(stats, 'light');
  assert.equal(XMLValidator.validate(svg), true);
  assert.doesNotMatch(svg, /<script>/);
});
