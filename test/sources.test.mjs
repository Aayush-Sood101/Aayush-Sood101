import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  collectStats,
  fetchCodeChef,
  fetchCodeforces,
  fetchGitHub,
  fetchLeetCode,
  parseCodeChef,
} from '../scripts/lib/sources.mjs';

// A fake fetch that answers from a list of [urlPrefix, handler] pairs.
function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, init });
    const route = routes.find(([prefix]) => url.startsWith(prefix));
    if (!route) throw new Error(`unexpected request to ${url}`);
    const { status = 200, json, text } = await route[1](url, init);
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => json,
      text: async () => text ?? JSON.stringify(json),
    };
  };
  impl.calls = calls;
  return impl;
}

const weeks = Array.from({ length: 53 }, (_, i) => ({
  firstDay: new Date(Date.UTC(2026, 0, 4 + 7 * i)).toISOString().slice(0, 10),
  contributionDays: [{ contributionCount: i % 5 }, { contributionCount: 1 }],
}));

const githubPage = (hasNextPage, stars) => ({
  data: {
    user: {
      contributionsCollection: {
        contributionCalendar: { totalContributions: 159, weeks },
      },
      repositories: {
        totalCount: 44,
        pageInfo: { hasNextPage, endCursor: hasNextPage ? 'c1' : null },
        nodes: stars.map((stargazerCount) => ({ stargazerCount })),
      },
    },
  },
});

test('fetchGitHub sums weekly contributions, follows pages and sends the token', async () => {
  let page = 0;
  const fetchImpl = fakeFetch([
    ['https://api.github.com/graphql', () => ({ json: page++ === 0 ? githubPage(true, [1, 2]) : githubPage(false, [3]) })],
  ]);
  const result = await fetchGitHub({ login: 'me', token: 't0k', fetchImpl });
  assert.equal(result.publicRepos, 44);
  assert.equal(result.stars, 6);
  assert.equal(result.contributions.total, 159);
  assert.equal(result.contributions.weeks.length, 53);
  assert.deepEqual(result.contributions.weeks[3], { start: '2026-01-25', count: 4 });
  assert.equal(fetchImpl.calls.length, 2);
  assert.equal(fetchImpl.calls[0].init.headers.Authorization, 'Bearer t0k');
  assert.equal(JSON.parse(fetchImpl.calls[1].init.body).variables.after, 'c1');
});

test('fetchGitHub refuses to run without a token and surfaces GraphQL errors', async () => {
  await assert.rejects(fetchGitHub({ login: 'me', token: '' }), /GITHUB_TOKEN/);
  const fetchImpl = fakeFetch([
    ['https://api.github.com/graphql', () => ({ json: { errors: [{ message: 'Bad credentials' }] } })],
  ]);
  await assert.rejects(fetchGitHub({ login: 'me', token: 'x', fetchImpl }), /Bad credentials/);
});

test('fetchLeetCode returns the difficulty split and total submissions', async () => {
  const fetchImpl = fakeFetch([
    ['https://leetcode.com/graphql', () => ({
      json: { data: { matchedUser: { submitStatsGlobal: {
        acSubmissionNum: [
          { difficulty: 'All', count: 534 }, { difficulty: 'Easy', count: 303 },
          { difficulty: 'Medium', count: 218 }, { difficulty: 'Hard', count: 13 },
        ],
        totalSubmissionNum: [{ difficulty: 'All', submissions: 1883 }],
      } } } },
    })],
  ]);
  assert.deepEqual(await fetchLeetCode({ username: 'u', fetchImpl }), {
    solved: 534, easy: 303, medium: 218, hard: 13, submissions: 1883,
  });
});

test('fetchLeetCode rejects unknown users and inconsistent numbers', async () => {
  const missing = fakeFetch([['https://leetcode.com/', () => ({ json: { data: { matchedUser: null } } })]]);
  await assert.rejects(fetchLeetCode({ username: 'u', fetchImpl: missing }), /not found/);
  const broken = fakeFetch([['https://leetcode.com/', () => ({
    json: { data: { matchedUser: { submitStatsGlobal: {
      acSubmissionNum: [
        { difficulty: 'All', count: 10 }, { difficulty: 'Easy', count: 1 },
        { difficulty: 'Medium', count: 1 }, { difficulty: 'Hard', count: 1 },
      ],
      totalSubmissionNum: [{ difficulty: 'All', submissions: 20 }],
    } } } },
  })]]);
  await assert.rejects(fetchLeetCode({ username: 'u', fetchImpl: broken }), /do not add up/);
});

test('fetchCodeforces counts distinct accepted problems only', async () => {
  const fetchImpl = fakeFetch([
    ['https://codeforces.com/api/user.status', () => ({
      json: { status: 'OK', result: [
        { verdict: 'OK', problem: { contestId: 1, index: 'A' } },
        { verdict: 'OK', problem: { contestId: 1, index: 'A' } },
        { verdict: 'WRONG_ANSWER', problem: { contestId: 1, index: 'B' } },
        { verdict: 'OK', problem: { contestId: 2, index: 'A' } },
      ] },
    })],
  ]);
  assert.deepEqual(await fetchCodeforces({ handle: 'h', fetchImpl }), { solved: 2 });
  const failed = fakeFetch([['https://codeforces.com/', () => ({ json: { status: 'FAILED', comment: 'handle not found' } })]]);
  await assert.rejects(fetchCodeforces({ handle: 'h', fetchImpl: failed }), /handle not found/);
});

test('parseCodeChef reads the rating when present and returns null otherwise', () => {
  const html = '<div class="rating-number">1550</div><small>(Highest Rating 1612)</small><span class="rating">2&#9733;</span>';
  assert.deepEqual(parseCodeChef(html), { rating: 1550, highest: 1612, stars: 2 });
  assert.equal(parseCodeChef('<h3>Contests (0)</h3>'), null);
});

test('fetchCodeChef turns HTTP errors into rejections', async () => {
  const fetchImpl = fakeFetch([['https://www.codechef.com/', () => ({ status: 503, text: '' })]]);
  await assert.rejects(fetchCodeChef({ handle: 'h', fetchImpl }), /HTTP 503/);
});

test('collectStats marks fresh, stale, manual and missing sources', async () => {
  const now = new Date('2027-01-02T00:00:00Z');
  const prev = {
    sources: {
      leetcode: { status: 'ok', fetchedAt: '2027-01-01T00:00:00.000Z', data: { solved: 500 } },
      codeforces: { status: 'missing', fetchedAt: null, data: null },
    },
  };
  const stats = await collectStats({
    now,
    prev,
    manual: { codechef: { bestRank: 1004 } },
    fetchers: {
      github: async () => ({ publicRepos: 44 }),
      leetcode: async () => { throw new Error('HTTP 429 from leetcode.com'); },
      codechef: async () => null,
      codeforces: async () => { throw new Error('timeout'); },
    },
  });
  assert.equal(stats.generatedAt, '2027-01-02T00:00:00.000Z');
  assert.deepEqual(stats.sources.github, { status: 'ok', fetchedAt: now.toISOString(), data: { publicRepos: 44 } });
  assert.equal(stats.sources.leetcode.status, 'stale');
  assert.equal(stats.sources.leetcode.fetchedAt, '2027-01-01T00:00:00.000Z');
  assert.deepEqual(stats.sources.leetcode.data, { solved: 500 });
  assert.match(stats.sources.leetcode.error, /429/);
  assert.equal(stats.sources.codechef.status, 'manual');
  assert.deepEqual(stats.sources.codechef.data, { bestRank: 1004 });
  assert.equal(stats.sources.codeforces.status, 'missing');
  assert.equal(stats.sources.codeforces.data, null);
});

test('a stale value stays stale (keeps its original date) across repeated failures', async () => {
  const first = { sources: { leetcode: { status: 'stale', fetchedAt: '2026-12-30T00:00:00.000Z', data: { solved: 1 } } } };
  const stats = await collectStats({
    prev: first,
    fetchers: { leetcode: async () => { throw new Error('down'); } },
  });
  assert.equal(stats.sources.leetcode.status, 'stale');
  assert.equal(stats.sources.leetcode.fetchedAt, '2026-12-30T00:00:00.000Z');
});
