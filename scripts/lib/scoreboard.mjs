// Renders the stats card as a self-contained SVG, one per colour theme.
import {
  DIFFICULTY,
  FONT_MONO,
  FONT_SANS,
  REDUCED_MOTION_CSS,
  THEMES,
  dayMonth,
  escapeXml,
  formatCount,
  monthYear,
  round,
} from './svg.mjs';

const WIDTH = 880;
const PAD = 24;
const GAP = 16;
const TILE_Y = 58;
const TILE_H = 140;
const HEIGHT = TILE_Y + TILE_H + 22;
const TILE_W = (WIDTH - PAD * 2 - GAP * 3) / 4;
const MISSING = '—';

// Turns one source from stats.json into the strings a tile shows.
export function describeTiles(stats) {
  const s = stats.sources ?? {};
  const tiles = [];

  const gh = s.github;
  tiles.push({
    key: 'github',
    label: 'GitHub',
    status: gh?.status ?? 'missing',
    fetchedAt: gh?.fetchedAt,
    value: gh?.data ? formatCount(gh.data.contributions.total) : MISSING,
    caption: gh?.data ? 'contributions, last 12 months' : 'unavailable right now',
    extra: gh?.data
      ? `${formatCount(gh.data.publicRepos)} public repos · ${formatCount(gh.data.stars)} stars`
      : '',
  });

  const lc = s.leetcode;
  tiles.push({
    key: 'leetcode',
    label: 'LeetCode',
    status: lc?.status ?? 'missing',
    fetchedAt: lc?.fetchedAt,
    value: lc?.data ? formatCount(lc.data.solved) : MISSING,
    caption: lc?.data ? 'problems solved' : 'unavailable right now',
    split: lc?.data ? { easy: lc.data.easy, medium: lc.data.medium, hard: lc.data.hard } : null,
    extra: lc?.data
      ? `${formatCount(lc.data.easy)} easy · ${formatCount(lc.data.medium)} med · ${formatCount(lc.data.hard)} hard`
      : '',
  });

  const cc = s.codechef;
  const ccLive = cc?.data && Number.isInteger(cc.data.rating);
  const ccRank = cc?.data && Number.isInteger(cc.data.bestRank);
  tiles.push({
    key: 'codechef',
    label: 'CodeChef',
    status: cc?.status ?? 'missing',
    fetchedAt: cc?.fetchedAt,
    value: ccLive ? formatCount(cc.data.rating) : ccRank ? `#${formatCount(cc.data.bestRank)}` : MISSING,
    caption: ccLive ? 'rating' : ccRank ? 'global rank' : 'unavailable right now',
    extra: ccLive
      ? [cc.data.highest && `highest ${formatCount(cc.data.highest)}`, cc.data.stars && `${cc.data.stars}★`]
          .filter(Boolean)
          .join(' · ')
      : ccRank
        ? [cc.data.contest, cc.data.contestDate && monthYear(cc.data.contestDate)].filter(Boolean).join(' · ')
        : '',
  });

  const cf = s.codeforces;
  tiles.push({
    key: 'codeforces',
    label: 'Codeforces',
    status: cf?.status ?? 'missing',
    fetchedAt: cf?.fetchedAt,
    value: cf?.data ? formatCount(cf.data.solved) : MISSING,
    caption: cf?.data ? 'problems solved' : 'unavailable right now',
    extra: cf?.data ? 'as kingopro' : '',
  });

  return tiles;
}

function splitBar(split, x, y, width, theme) {
  const total = split.easy + split.medium + split.hard;
  let out = `<rect x="${x}" y="${y}" width="${width}" height="6" rx="3" fill="${theme.track}"/>`;
  if (!total) return out;
  let cursor = x;
  const parts = ['easy', 'medium', 'hard'].map((k) => {
    const w = round((split[k] / total) * width);
    const part = `<rect class="bar" x="${round(cursor)}" y="${y}" width="${w}" height="6" fill="${DIFFICULTY[k]}"/>`;
    cursor += w;
    return part;
  });
  // Clip to rounded ends so the segments read as one bar.
  return `${out}<clipPath id="bar-clip"><rect x="${x}" y="${y}" width="${width}" height="6" rx="3"/></clipPath><g clip-path="url(#bar-clip)">${parts.join('')}</g>`;
}

function tile(t, i, theme) {
  const x = round(PAD + i * (TILE_W + GAP));
  const ix = round(x + 18);
  const y = TILE_Y;
  const stale =
    t.status === 'stale' && t.fetchedAt
      ? `<text x="${round(x + TILE_W - 14)}" y="${y + 26}" text-anchor="end" class="note">as of ${escapeXml(dayMonth(t.fetchedAt))}</text>`
      : '';
  const body = t.split
    ? `${splitBar(t.split, ix, y + 104, round(TILE_W - 36), theme)}<text x="${ix}" y="${y + 126}" class="extra">${escapeXml(t.extra)}</text>`
    : `<text x="${ix}" y="${y + 120}" class="extra">${escapeXml(t.extra)}</text>`;
  return `<g class="tile" style="animation-delay:${(i * 0.12).toFixed(2)}s">
<rect x="${x}" y="${y}" width="${round(TILE_W)}" height="${TILE_H}" rx="10" fill="${theme.tile}" stroke="${theme.border}"/>
<circle cx="${ix + 4}" cy="${y + 22}" r="4" fill="${theme.brand[t.key]}"/>
<text x="${ix + 14}" y="${y + 26}" class="label">${escapeXml(t.label)}</text>${stale}
<text x="${ix}" y="${y + 70}" class="value">${escapeXml(t.value)}</text>
<text x="${ix}" y="${y + 90}" class="caption">${escapeXml(t.caption)}</text>
${body}
</g>`;
}

export function renderScoreboard(stats, themeName = 'dark') {
  const theme = THEMES[themeName];
  if (!theme) throw new Error(`Unknown theme "${themeName}"`);
  const tiles = describeTiles(stats);
  const updated = String(stats.generatedAt ?? '').slice(0, 10);
  const summary = tiles.map((t) => `${t.label}: ${t.value} ${t.caption}`).join('; ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-labelledby="title desc">
<title id="title">Aayush Sood's coding stats</title>
<desc id="desc">${escapeXml(summary)}. Updated ${escapeXml(updated)}.</desc>
<style>
text { font-family: ${FONT_SANS}; fill: ${theme.text}; }
.head { font-size: 16px; font-weight: 600; }
.stamp { font-family: ${FONT_MONO}; font-size: 12px; fill: ${theme.muted}; }
.label { font-size: 13px; font-weight: 600; fill: ${theme.muted}; }
.value { font-size: 34px; font-weight: 700; font-variant-numeric: tabular-nums; }
.caption { font-size: 12.5px; fill: ${theme.muted}; }
.extra { font-size: 11.5px; fill: ${theme.muted}; }
.note { font-family: ${FONT_MONO}; font-size: 10.5px; fill: ${theme.muted}; }
.tile { animation: rise 0.6s ease-out backwards; }
.bar { transform-box: fill-box; transform-origin: left center; animation: grow 0.9s 0.5s ease-out backwards; }
@keyframes rise { from { opacity: 0; transform: translateY(8px); } }
@keyframes grow { from { transform: scaleX(0); } }
${REDUCED_MOTION_CSS}
</style>
<rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${HEIGHT - 1}" rx="14" fill="${theme.bg}" stroke="${theme.border}"/>
<text x="${PAD}" y="36" class="head">Scoreboard</text>
<text x="${WIDTH - PAD}" y="36" text-anchor="end" class="stamp">updated ${escapeXml(updated)} · rebuilt daily by GitHub Actions</text>
${tiles.map((t, i) => tile(t, i, theme)).join('\n')}
</svg>
`;
}
