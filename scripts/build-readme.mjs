// Regenerates the README sections that come from profile/*.json.
// Usage: node scripts/build-readme.mjs [--check]
//   --check  exit 1 (without writing) if the README is out of date
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { codeBlock, replaceSection } from './lib/readme.mjs';
import { compactJson } from './lib/fhir.mjs';
import { renderGitLog } from './lib/gitlog.mjs';

const root = new URL('../', import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));

export function buildReadme(markdown, { practitioner, timeline }) {
  let out = markdown;
  out = replaceSection(out, 'CAREER', codeBlock(renderGitLog(timeline.entries), 'text'));
  out = replaceSection(out, 'FHIR', codeBlock(compactJson(practitioner, { width: 92 }), 'json'));
  return out;
}

function main() {
  const readmeUrl = new URL('README.md', root);
  const current = readFileSync(readmeUrl, 'utf8');
  const next = buildReadme(current, {
    practitioner: readJson('profile/practitioner.json'),
    timeline: readJson('profile/timeline.json'),
  });
  if (process.argv.includes('--check')) {
    if (next !== current) {
      console.error('README.md is out of date. Run `npm run build:readme` and commit the result.');
      process.exit(1);
    }
    console.log('README.md is up to date.');
    return;
  }
  if (next !== current) writeFileSync(readmeUrl, next);
  console.log(next === current ? 'README.md already up to date.' : 'README.md updated.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
