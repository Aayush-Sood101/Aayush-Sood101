// Rebuilds the README's GUESTBOOK section from issues the owner labelled `showcase`.
// Each diagram is rebuilt from the bot's hidden JSON payload, never from visitor text.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { githubClient } from './lib/github.mjs';
import { LABELS, LIMITS, decodePayload, renderShowcase } from './lib/guestbook.mjs';
import { replaceSection } from './lib/readme.mjs';

const BOT = 'github-actions[bot]';

export async function collectShowcase({ gh, repo }) {
  const issues = await gh.get(
    `/repos/${repo}/issues?labels=${LABELS.showcase}&state=all&sort=created&direction=desc&per_page=20`,
  );
  const entries = [];
  for (const issue of issues) {
    if (issue.pull_request || entries.length >= LIMITS.showcase) continue;
    const comments = await gh.get(`/repos/${repo}/issues/${issue.number}/comments?per_page=100`);
    const payload = comments
      .filter((c) => c.user?.login === BOT)
      .map((c) => decodePayload(c.body))
      .filter(Boolean)
      .at(-1);
    if (payload) entries.push({ number: issue.number, author: payload.author || issue.user?.login, model: payload.model });
  }
  return entries;
}

async function main() {
  const repo = process.env.REPO;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) throw new Error('REPO must be set');
  const gh = githubClient({ token: process.env.GITHUB_TOKEN });
  const entries = await collectShowcase({ gh, repo });
  const readmeUrl = new URL('../README.md', import.meta.url);
  const current = readFileSync(readmeUrl, 'utf8');
  const next = replaceSection(current, 'GUESTBOOK', renderShowcase(entries, repo));
  const changed = next !== current;
  if (changed) writeFileSync(readmeUrl, next);
  console.log(`${entries.length} showcased diagram(s); README ${changed ? 'updated' : 'unchanged'}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}
