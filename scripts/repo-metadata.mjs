// Keeps repo descriptions, topics and homepages accurate, drawing only on each repo's own
// README, code and dependency files.
//
//   GITHUB_TOKEN=... node scripts/repo-metadata.mjs --collect
//       Reads every public repo the owner has and writes .cache/repo-facts.json for review.
//   GITHUB_TOKEN=... node scripts/repo-metadata.mjs --plan
//       Prints the changes repo-metadata/descriptions.json would make. Writes nothing.
//   GITHUB_TOKEN=... node scripts/repo-metadata.mjs --apply
//       Backs up current values to repo-metadata/backup.json, then applies the changes.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { findBannedMetadataTerm } from './lib/banned.mjs';

const OWNER = 'Aayush-Sood101';
const API = 'https://api.github.com';
const root = new URL('../', import.meta.url);
export const TOPIC = /^[a-z0-9][a-z0-9-]{0,49}$/;

function client(token) {
  if (!token) throw new Error('GITHUB_TOKEN is not set');
  return async (method, path, body, { raw = false } = {}) => {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'Aayush-Sood101-repo-metadata',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${method} ${path} failed: HTTP ${res.status}`);
    return raw ? res.text() : res.json();
  };
}

async function listRepos(gh) {
  const repos = [];
  for (let page = 1; page <= 5; page++) {
    const batch = await gh('GET', `/users/${OWNER}/repos?type=owner&per_page=100&page=${page}`);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos.filter((r) => !r.archived && !r.private).sort((a, b) => a.name.localeCompare(b.name));
}

const DEP_FILES = ['package.json', 'requirements.txt', 'pyproject.toml', 'pom.xml', 'build.gradle', 'go.mod', 'Cargo.toml'];

async function facts(gh, repo) {
  const full = await gh('GET', `/repos/${OWNER}/${repo.name}`);
  const [readme, languages, rootTree] = await Promise.all([
    gh('GET', `/repos/${OWNER}/${repo.name}/readme`, null, { raw: true }),
    gh('GET', `/repos/${OWNER}/${repo.name}/languages`),
    gh('GET', `/repos/${OWNER}/${repo.name}/contents/`),
  ]);
  const files = Array.isArray(rootTree) ? rootTree.map((f) => (f.type === 'dir' ? `${f.name}/` : f.name)) : [];
  const deps = {};
  // Dependency files at the root and one level down (frontend/, backend/ ...).
  const candidates = [
    ...DEP_FILES.filter((f) => files.includes(f)),
    ...(Array.isArray(rootTree) ? rootTree.filter((f) => f.type === 'dir').slice(0, 6) : []).flatMap((d) =>
      ['package.json', 'requirements.txt'].map((f) => `${d.name}/${f}`),
    ),
  ];
  for (const path of candidates) {
    const text = await gh('GET', `/repos/${OWNER}/${repo.name}/contents/${path}`, null, { raw: true });
    if (!text) continue;
    if (path.endsWith('package.json')) {
      try {
        const pkg = JSON.parse(text);
        deps[path] = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
      } catch {
        deps[path] = ['(unparseable package.json)'];
      }
    } else {
      deps[path] = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(0, 60);
    }
  }
  return {
    name: repo.name,
    fork: repo.fork,
    parent: full.parent?.full_name ?? null,
    description: repo.description,
    homepage: repo.homepage,
    topics: repo.topics ?? [],
    language: repo.language,
    languages,
    created: repo.created_at?.slice(0, 10),
    pushed: repo.pushed_at?.slice(0, 10),
    stars: repo.stargazers_count,
    files,
    deps,
    readme: readme ? readme.slice(0, 6000) : null,
  };
}

export function validateEntry(entry) {
  const problems = [];
  if (entry.description != null) {
    if (entry.description.length > 160) problems.push('description over 160 characters');
    if (!entry.source) problems.push('description without a source');
  }
  for (const t of entry.topics ?? []) if (!TOPIC.test(t)) problems.push(`bad topic "${t}"`);
  if ((entry.topics ?? []).length > 6) problems.push('more than 6 topics');
  if (entry.homepage && !/^https:\/\//.test(entry.homepage)) problems.push('homepage must be https');
  const banned = findBannedMetadataTerm(JSON.stringify({ ...entry, name: undefined }));
  if (banned) problems.push(`mentions "${banned}"`);
  return problems;
}

function loadPlan() {
  const plan = JSON.parse(readFileSync(new URL('repo-metadata/descriptions.json', root), 'utf8'));
  const problems = plan.repos.flatMap((e) => validateEntry(e).map((p) => `${e.name}: ${p}`));
  if (problems.length) throw new Error(`descriptions.json has problems:\n${problems.join('\n')}`);
  return plan;
}

function diff(entry, current) {
  const changes = {};
  if (entry.description !== undefined && (entry.description ?? '') !== (current.description ?? '')) {
    changes.description = entry.description ?? '';
  }
  if (entry.homepage !== undefined && (entry.homepage ?? '') !== (current.homepage ?? '')) {
    changes.homepage = entry.homepage ?? '';
  }
  const topics = entry.topics;
  const topicsChanged = topics !== undefined && [...topics].sort().join() !== [...(current.topics ?? [])].sort().join();
  return { changes, topics: topicsChanged ? topics : null };
}

async function main() {
  const gh = client(process.env.GITHUB_TOKEN);
  const mode = ['--collect', '--plan', '--apply'].find((m) => process.argv.includes(m));
  if (!mode) throw new Error('Pass --collect, --plan or --apply');

  if (mode === '--collect') {
    const repos = await listRepos(gh);
    const out = [];
    for (const repo of repos) out.push(await facts(gh, repo));
    mkdirSync(new URL('.cache/', root), { recursive: true });
    writeFileSync(new URL('.cache/repo-facts.json', root), JSON.stringify(out, null, 2));
    console.log(`Collected ${out.length} repos into .cache/repo-facts.json`);
    return;
  }

  const plan = loadPlan();
  const repos = new Map((await listRepos(gh)).map((r) => [r.name, r]));
  const work = [];
  for (const entry of plan.repos) {
    const current = repos.get(entry.name);
    if (!current) throw new Error(`${entry.name} is not one of ${OWNER}'s public repos`);
    const { changes, topics } = diff(entry, current);
    if (Object.keys(changes).length || topics) work.push({ entry, current, changes, topics });
  }
  for (const { entry, current, changes, topics } of work) {
    console.log(`\n${entry.name}`);
    for (const [k, v] of Object.entries(changes)) console.log(`  ${k}: ${JSON.stringify(current[k] ?? '')} -> ${JSON.stringify(v)}`);
    if (topics) console.log(`  topics: ${JSON.stringify(current.topics ?? [])} -> ${JSON.stringify(topics)}`);
  }
  console.log(`\n${work.length} repo(s) would change.`);
  if (mode === '--plan' || !work.length) return;

  const backup = work.map(({ current }) => ({
    name: current.name,
    description: current.description,
    homepage: current.homepage,
    topics: current.topics ?? [],
  }));
  writeFileSync(new URL('repo-metadata/backup.json', root), `${JSON.stringify(backup, null, 2)}\n`);
  for (const { entry, changes, topics } of work) {
    if (Object.keys(changes).length) await gh('PATCH', `/repos/${OWNER}/${entry.name}`, changes);
    if (topics) await gh('PUT', `/repos/${OWNER}/${entry.name}/topics`, { names: topics });
    console.log(`updated ${entry.name}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}
