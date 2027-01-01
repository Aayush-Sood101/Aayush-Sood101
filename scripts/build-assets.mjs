// Collects live stats and writes the generated images to dist/.
// Usage:
//   GITHUB_TOKEN=... node scripts/build-assets.mjs [--prev path/to/stats.json] [--dry-run]
//     --prev     previous stats.json, used for last-known values when a source fails
//     --dry-run  print the collected stats and write nothing
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  collectStats,
  fetchCodeChef,
  fetchCodeforces,
  fetchGitHub,
  fetchLeetCode,
} from './lib/sources.mjs';
import { renderScoreboard } from './lib/scoreboard.mjs';
import { renderBanner } from './lib/ridgeline.mjs';

export const HANDLES = Object.freeze({
  github: 'Aayush-Sood101',
  leetcode: 'Aayush__Sood',
  codeforces: 'kingopro',
  codechef: 'aayush_sood',
});

const root = new URL('../', import.meta.url);

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i === -1 ? null : process.argv[i + 1];
}

function readJsonIfPresent(path) {
  if (!path || !existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    console.warn(`Ignoring unreadable ${path}: ${err.message}`);
    return null;
  }
}

export function renderAssets(stats) {
  const files = { 'stats.json': `${JSON.stringify(stats, null, 2)}\n` };
  const contributions = stats.sources.github?.data?.contributions ?? { weeks: [], total: 0 };
  for (const theme of ['light', 'dark']) {
    files[`banner-${theme}.svg`] = renderBanner(contributions, theme);
    files[`scoreboard-${theme}.svg`] = renderScoreboard(stats, theme);
  }
  return files;
}

export function writeAssets(stats, outDir) {
  mkdirSync(outDir, { recursive: true });
  const files = renderAssets(stats);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(new URL(name, outDir), content);
  }
  return Object.keys(files);
}

async function main() {
  const stats = await collectStats({
    prev: readJsonIfPresent(argValue('--prev')),
    manual: readJsonIfPresent(fileURLToPath(new URL('profile/manual-stats.json', root))) ?? {},
    fetchers: {
      github: () => fetchGitHub({ login: HANDLES.github, token: process.env.GITHUB_TOKEN }),
      leetcode: () => fetchLeetCode({ username: HANDLES.leetcode }),
      codeforces: () => fetchCodeforces({ handle: HANDLES.codeforces }),
      codechef: () => fetchCodeChef({ handle: HANDLES.codechef }),
    },
  });

  for (const [name, source] of Object.entries(stats.sources)) {
    const note = source.error ? ` (${source.error})` : '';
    console.error(`${name.padEnd(10)} ${source.status}${note}`);
  }

  if (process.argv.includes('--dry-run')) {
    console.log(JSON.stringify(stats, null, 2));
    return;
  }
  const written = writeAssets(stats, new URL('dist/', root));
  console.error(`Wrote ${written.map((f) => `dist/${f}`).join(', ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.stack ?? err.message);
    process.exit(1);
  });
}
