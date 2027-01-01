// The hero banner: a Himalayan skyline whose front ridge is drawn from my weekly GitHub
// contributions. The two ranges behind it are fixed (seeded) scenery, loosely after the
// Dhauladhar range above Palampur.
import {
  FONT_MONO,
  FONT_SANS,
  REDUCED_MOTION_CSS,
  escapeXml,
  formatCount,
  monthYear,
  round,
  seededRandom,
} from './svg.mjs';

export const WIDTH = 1200;
export const HEIGHT = 320;
const FRONT = { base: HEIGHT, minH: 44, maxH: 152 };
// Everything above these heights (smaller y) is drawn as snow.
const SNOW_LINE = { far: 154, front: 182 };

const SCENES = {
  dark: {
    sky: ['#070b17', '#121a36', '#2a2550'],
    far: '#262f57',
    mid: '#1a2142',
    front: ['#10172c', '#0a0e1b'],
    snow: '#dbe5ff',
    snowFar: 0.32,
    title: '#f0f6fc',
    subtitle: '#a9b6d8',
    caption: '#7d8bb5',
    marker: '#ffd166',
  },
  light: {
    sky: ['#9cc7f2', '#cfe6fb', '#fdf0d5'],
    far: '#b3c2d9',
    mid: '#8597b3',
    front: ['#34435a', '#222d3f'],
    snow: '#ffffff',
    snowFar: 0.75,
    title: '#0f172a',
    subtitle: '#334155',
    caption: '#c3cfdf',
    marker: '#d9480f',
  },
};

// Height of the front ridge above the bottom edge for each week. A square-root scale keeps quiet
// weeks visible next to busy ones; empty weeks become low, slightly uneven foothills.
export function ridgeHeights(counts, { minH = FRONT.minH, maxH = FRONT.maxH, seed = 11 } = {}) {
  const rand = seededRandom(seed);
  const max = Math.max(0, ...counts);
  return counts.map((count) => {
    const jitter = rand() * 14;
    if (!max || count <= 0) return round(minH + jitter);
    return round(minH + 14 + (maxH - minH - 14) * Math.sqrt(count / max));
  });
}

// Week peaks plus one slightly lowered point between each pair, for a rocky outline.
export function ridgePoints(heights, { width = WIDTH, base = FRONT.base, seed = 23 } = {}) {
  const rand = seededRandom(seed);
  const n = heights.length;
  const step = n > 1 ? width / (n - 1) : width;
  const points = [];
  heights.forEach((h, i) => {
    const x = n > 1 ? i * step : width / 2;
    if (i > 0) {
      const mid = (heights[i - 1] + h) / 2 - rand() * 9;
      points.push({ x: round(x - step / 2), y: round(base - mid) });
    }
    points.push({ x: round(x), y: round(base - h), peak: true, week: i });
  });
  return points;
}

// Seeded background range: alternating peaks and saddles, roughened by midpoint displacement.
export function fractalRidge({ seed, top, bottom, peaks = 11, roughness = 0.5, depth = 4 }) {
  const rand = seededRandom(seed);
  const span = bottom - top;
  let ys = Array.from({ length: peaks * 2 + 1 }, (_, i) =>
    i % 2 ? top + rand() * span * 0.5 : top + span * (0.55 + rand() * 0.45),
  );
  let amplitude = span * 0.3;
  for (let d = 0; d < depth; d++) {
    const next = [];
    for (let i = 0; i < ys.length - 1; i++) {
      next.push(ys[i]);
      const mid = (ys[i] + ys[i + 1]) / 2 + (rand() - 0.5) * amplitude;
      next.push(Math.min(bottom, Math.max(top, mid)));
    }
    next.push(ys.at(-1));
    ys = next;
    amplitude *= roughness;
  }
  const step = WIDTH / (ys.length - 1);
  return ys.map((y, i) => ({ x: round(i * step), y: round(y) }));
}

const line = (points) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');
const area = (points) => `${line(points)} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`;

function stars(seed) {
  const rand = seededRandom(seed);
  const out = [];
  for (let i = 0; i < 70; i++) {
    const x = round(rand() * WIDTH);
    const y = round(rand() * 190);
    const r = round(0.5 + rand() * 1.2);
    const twinkle = rand() < 0.45;
    const style = twinkle
      ? ` class="twinkle" style="animation-duration:${(2.5 + rand() * 4).toFixed(1)}s;animation-delay:${(rand() * 4).toFixed(1)}s"`
      : ` opacity="${(0.35 + rand() * 0.5).toFixed(2)}"`;
    out.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="#ffffff"${style}/>`);
  }
  return out.join('');
}

function celestial(themeName) {
  if (themeName === 'dark') {
    return `<mask id="crescent"><circle cx="1058" cy="70" r="26" fill="#fff"/><circle cx="1069" cy="62" r="23" fill="#000"/></mask>
<circle cx="1058" cy="70" r="26" fill="#f3f0e1" mask="url(#crescent)"/>
<line class="shooting" x1="760" y1="40" x2="700" y2="70" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>`;
  }
  return `<circle cx="1040" cy="92" r="70" fill="url(#glow)" class="glow"/><circle cx="1040" cy="92" r="30" fill="#fff4c2"/>`;
}

function busiestWeek(weeks, points, theme) {
  let best = -1;
  weeks.forEach((w, i) => {
    if (w.count > 0 && (best === -1 || w.count > weeks[best].count)) best = i;
  });
  if (best === -1) return '';
  const p = points.find((q) => q.peak && q.week === best);
  const label = `busiest week · ${formatCount(weeks[best].count)} · ${monthYear(weeks[best].start)}`;
  const anchor = p.x > WIDTH - 220 ? 'end' : p.x < 160 ? 'start' : 'middle';
  const dx = anchor === 'end' ? -6 : anchor === 'start' ? 6 : 0;
  return `<g class="marker">
<line x1="${p.x}" y1="${round(p.y - 6)}" x2="${p.x}" y2="${round(p.y - 20)}" stroke="${theme.marker}" stroke-width="1.5"/>
<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="${theme.marker}"/>
<text x="${round(p.x + dx)}" y="${round(p.y - 26)}" text-anchor="${anchor}" class="mark">${escapeXml(label)}</text>
</g>`;
}

export function renderBanner({ weeks = [], total = 0 } = {}, themeName = 'dark') {
  const theme = SCENES[themeName];
  if (!theme) throw new Error(`Unknown theme "${themeName}"`);
  const safeWeeks = weeks.length ? weeks : Array.from({ length: 52 }, () => ({ start: '', count: 0 }));
  const heights = ridgeHeights(safeWeeks.map((w) => w.count));
  const points = ridgePoints(heights);
  const far = fractalRidge({ seed: 1470, top: 112, bottom: 225, peaks: 9 });
  const mid = fractalRidge({ seed: 4750, top: 168, bottom: 258, peaks: 13 });
  const caption = total
    ? `front ridge = my GitHub contributions per week, last 12 months · ${formatCount(total)} in total`
    : 'front ridge = my GitHub contributions per week, last 12 months';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-labelledby="title desc">
<title id="title">Aayush Sood</title>
<desc id="desc">A mountain skyline. The front ridge is drawn from ${formatCount(total)} GitHub contributions over the last 12 months, one peak per week.</desc>
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${theme.sky[0]}"/><stop offset="0.55" stop-color="${theme.sky[1]}"/><stop offset="1" stop-color="${theme.sky[2]}"/></linearGradient>
<linearGradient id="front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${theme.front[0]}"/><stop offset="1" stop-color="${theme.front[1]}"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#fff1b8" stop-opacity="0.9"/><stop offset="1" stop-color="#fff1b8" stop-opacity="0"/></radialGradient>
<clipPath id="far-clip"><path d="${area(far)}"/></clipPath>
<clipPath id="front-clip"><path d="${area(points)}"/></clipPath>
<clipPath id="frame"><rect width="${WIDTH}" height="${HEIGHT}" rx="16"/></clipPath>
</defs>
<style>
text { font-family: ${FONT_SANS}; }
.name { font-size: 54px; font-weight: 700; fill: ${theme.title}; letter-spacing: -0.5px; }
.role { font-size: 18px; fill: ${theme.subtitle}; }
.cap { font-family: ${FONT_MONO}; font-size: 12.5px; fill: ${theme.caption}; }
.mark { font-family: ${FONT_MONO}; font-size: 12px; font-weight: 600; fill: ${theme.title}; }
.range { animation: rise 1.4s ease-out backwards; }
.range.mid { animation-delay: 0.25s; }
.front { animation: fade 1.2s 0.9s ease-out backwards; }
.ridge { stroke-dasharray: 1; stroke-dashoffset: 0; animation: draw 2.6s 0.3s ease-in-out backwards; }
.marker { animation: fade 0.6s 2.9s ease-out backwards; }
.intro { animation: fade 1s ease-out backwards; }
.twinkle { animation: twinkle 4s ease-in-out infinite alternate; }
.glow { transform-box: fill-box; transform-origin: center; animation: breathe 7s ease-in-out infinite alternate; }
.shooting { opacity: 0; animation: shoot 11s 4s linear infinite; }
@keyframes rise { from { opacity: 0; transform: translateY(14px); } }
@keyframes fade { from { opacity: 0; } }
@keyframes draw { from { stroke-dashoffset: 1; } }
@keyframes twinkle { from { opacity: 0.15; } to { opacity: 0.95; } }
@keyframes breathe { to { transform: scale(1.12); opacity: 0.75; } }
@keyframes shoot { 0% { opacity: 0; transform: translate(0, 0); } 2% { opacity: 1; } 6% { opacity: 0; transform: translate(-160px, 80px); } 100% { opacity: 0; } }
${REDUCED_MOTION_CSS}
@media (prefers-reduced-motion: reduce) { .shooting { display: none; } }
</style>
<g clip-path="url(#frame)">
<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#sky)"/>
${themeName === 'dark' ? stars(2027) : ''}
${celestial(themeName)}
<g class="range">
<path d="${area(far)}" fill="${theme.far}"/>
<rect width="${WIDTH}" height="${SNOW_LINE.far}" fill="${theme.snow}" opacity="${theme.snowFar}" clip-path="url(#far-clip)"/>
</g>
<path class="range mid" d="${area(mid)}" fill="${theme.mid}"/>
<g class="front">
<path d="${area(points)}" fill="url(#front)"/>
<rect width="${WIDTH}" height="${SNOW_LINE.front}" fill="${theme.snow}" opacity="0.9" clip-path="url(#front-clip)"/>
</g>
<path class="ridge" d="${line(points)}" pathLength="1" fill="none" stroke="${theme.snow}" stroke-width="2" stroke-linejoin="round" opacity="0.85"/>
${busiestWeek(safeWeeks, points, theme)}
<g class="intro">
<text x="56" y="70" class="name">Aayush Sood</text>
<text x="58" y="100" class="role">Software engineer · CSE (Data Science) at VIT Vellore · ex-Optum</text>
</g>
<text x="56" y="${HEIGHT - 18}" class="cap">${escapeXml(caption)}</text>
</g>
</svg>
`;
}
