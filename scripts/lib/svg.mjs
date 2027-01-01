// Shared helpers for the generated SVGs. Everything is self-contained: no external fonts,
// images or scripts, because GitHub serves README images through its camo proxy as <img>.

export function escapeXml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
  );
}

export const FONT_SANS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif";
export const FONT_MONO =
  "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

export const THEMES = Object.freeze({
  dark: {
    name: 'dark',
    bg: '#0d1117',
    tile: '#161b22',
    border: '#30363d',
    text: '#e6edf3',
    muted: '#8b949e',
    accent: '#58a6ff',
    track: '#21262d',
    brand: { github: '#e6edf3', leetcode: '#ffa116', codechef: '#c49a6c', codeforces: '#3b9ee0' },
  },
  light: {
    name: 'light',
    bg: '#ffffff',
    tile: '#f6f8fa',
    border: '#d0d7de',
    text: '#1f2328',
    muted: '#59636e',
    accent: '#0969da',
    track: '#e6e9ed',
    brand: { github: '#1f2328', leetcode: '#e08b00', codechef: '#5b4638', codeforces: '#1f8acb' },
  },
});

export const DIFFICULTY = Object.freeze({ easy: '#00b8a3', medium: '#ffb800', hard: '#ef4743' });

export const formatCount = (n) => Number(n).toLocaleString('en-US');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "2025-02" or "2025-02-19" or an ISO timestamp -> "Feb 2025"
export function monthYear(date) {
  const [year, month] = String(date).split('-').map(Number);
  if (!year || !month) return '';
  return `${MONTHS[month - 1]} ${year}`;
}

// ISO timestamp -> "30 Dec"
export function dayMonth(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

// Small deterministic PRNG (mulberry32) so static scenery looks the same on every run.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const round = (n) => Math.round(n * 10) / 10;

export const REDUCED_MOTION_CSS =
  '@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }';
