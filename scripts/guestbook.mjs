// Answers one "Ask LaymanDB" issue: checks limits, asks Gemini, replies, labels and closes.
// All issue content arrives through environment variables set by .github/workflows/guestbook.yml.
import { fileURLToPath } from 'node:url';
import { describeToDiagram, geminiOptionsFromEnv } from './lib/diagram.mjs';
import { githubClient } from './lib/github.mjs';
import {
  LABELS,
  failureReply,
  parseIssueForm,
  publicReason,
  rateLimitDecision,
  successReply,
} from './lib/guestbook.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;

async function recentRequests(gh, repo, now) {
  const since = new Date(now.getTime() - DAY_MS).toISOString();
  const all = [];
  for (let page = 1; page <= 3; page++) {
    const batch = await gh.get(
      `/repos/${repo}/issues?labels=${LABELS.request}&state=all&since=${encodeURIComponent(since)}&per_page=100&page=${page}`,
    );
    all.push(...batch.filter((i) => !i.pull_request));
    if (batch.length < 100) break;
  }
  return all;
}

export async function answerIssue({ env, gh, now = new Date(), diagram = describeToDiagram }) {
  const repo = env.REPO;
  const number = Number(env.ISSUE_NUMBER);
  const author = env.ISSUE_AUTHOR;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !Number.isInteger(number) || number <= 0) {
    throw new Error('REPO and ISSUE_NUMBER must be set');
  }

  async function reply(body, answered) {
    await gh.post(`/repos/${repo}/issues/${number}/comments`, { body });
    if (answered) await gh.post(`/repos/${repo}/issues/${number}/labels`, { labels: [LABELS.answered] });
    await gh.patch(`/repos/${repo}/issues/${number}`, {
      state: 'closed',
      state_reason: answered ? 'completed' : 'not_planned',
    });
  }

  const decision = rateLimitDecision({
    issues: await recentRequests(gh, repo, now),
    number,
    author,
    owner: env.OWNER,
    now,
  });
  if (!decision.allowed) {
    console.log(`#${number}: rate-limited`);
    await reply(failureReply({ author, reason: decision.reason }), false);
    return 'rate-limited';
  }

  const options = geminiOptionsFromEnv(env);
  let result;
  try {
    result = await diagram(parseIssueForm(env.ISSUE_BODY), options);
  } catch (err) {
    console.log(`#${number}: no diagram (${err.message})`);
    await reply(failureReply({ author, reason: publicReason(err) }), false);
    return 'failed';
  }
  console.log(`#${number}: ${result.model.entities.length} entities in ${result.ms} ms`);
  await reply(successReply({ author, model: result.model, modelName: options.model }), true);
  return 'answered';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  answerIssue({ env: process.env, gh: githubClient({ token: process.env.GITHUB_TOKEN }) }).catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}
