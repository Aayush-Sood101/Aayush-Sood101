import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XMLValidator } from 'fast-xml-parser';
import { HEIGHT, WIDTH, fractalRidge, renderBanner, ridgeHeights, ridgePoints } from '../scripts/lib/ridgeline.mjs';

const week = (i, count) => ({ start: new Date(Date.UTC(2026, 0, 4 + 7 * i)).toISOString().slice(0, 10), count });
const sample = { total: 258, weeks: [8, 0, 3, 0, 0, 0, 59, 13, 11].map((c, i) => week(i, c)) };

test('the banner is deterministic', () => {
  assert.equal(renderBanner(sample, 'dark'), renderBanner(sample, 'dark'));
  assert.equal(renderBanner(sample, 'light'), renderBanner(sample, 'light'));
});

test('taller weeks make taller peaks, and empty weeks stay low', () => {
  const h = ridgeHeights([0, 5, 59, 0]);
  assert.ok(h[2] > h[1], 'the busiest week is the tallest');
  assert.ok(h[1] > h[0] && h[1] > h[3], 'any activity beats an empty week');
  assert.ok(Math.max(...h) <= 152 && Math.min(...h) >= 44);
});

test('points span the full width and stay inside the canvas', () => {
  const points = ridgePoints(ridgeHeights(Array.from({ length: 53 }, (_, i) => i % 7)));
  assert.equal(points[0].x, 0);
  assert.equal(points.at(-1).x, WIDTH);
  assert.equal(points.filter((p) => p.peak).length, 53);
  for (const p of points) assert.ok(p.y > 0 && p.y <= HEIGHT);
  for (const p of fractalRidge({ seed: 1, top: 100, bottom: 200 })) assert.ok(p.y >= 100 && p.y <= 200);
});

test('edge cases render valid SVG: no data, all zeros, one spike, 53 weeks', () => {
  const cases = [
    {},
    { total: 0, weeks: Array.from({ length: 52 }, (_, i) => week(i, 0)) },
    { total: 90, weeks: Array.from({ length: 52 }, (_, i) => week(i, i === 30 ? 90 : 0)) },
    { total: 500, weeks: Array.from({ length: 53 }, (_, i) => week(i, (i * 37) % 23)) },
  ];
  for (const input of cases) {
    for (const theme of ['light', 'dark']) {
      const svg = renderBanner(input, theme);
      assert.equal(XMLValidator.validate(svg), true, `${theme} banner is not valid XML`);
      assert.ok(Buffer.byteLength(svg) < 60_000, 'banner must stay under 60 KB');
      assert.doesNotMatch(svg, /<script|href=|@import|NaN|undefined/);
    }
  }
});

test('the busiest week is labelled, and no label is drawn without activity', () => {
  assert.match(renderBanner(sample, 'dark'), /busiest week · 59 · Feb 2026/);
  const quiet = { total: 0, weeks: Array.from({ length: 52 }, (_, i) => week(i, 0)) };
  assert.doesNotMatch(renderBanner(quiet, 'dark'), /busiest week/);
});

test('the caption reports the real total and the banner respects reduced motion', () => {
  const svg = renderBanner(sample, 'light');
  assert.match(svg, /258 in total/);
  assert.match(svg, /prefers-reduced-motion: reduce/);
  assert.match(svg, /ex-Optum/);
  assert.throws(() => renderBanner(sample, 'sepia'), /Unknown theme/);
});
