// Fetches live numbers for the banner and scoreboard. Every fetcher takes an injectable
// `fetchImpl` so tests can run offline, and throws on anything it can't trust.

const TIMEOUT_MS = 15_000;
const UA = 'Aayush-Sood101-profile-bot (+https://github.com/Aayush-Sood101/Aayush-Sood101)';

async function getJson(fetchImpl, url, init = {}) {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS), ...init });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}

const isCount = (n) => Number.isInteger(n) && n >= 0;

function assertCounts(obj, where) {
  for (const [key, value] of Object.entries(obj)) {
    if (!isCount(value)) throw new Error(`${where}: "${key}" is not a non-negative integer`);
  }
  return obj;
}

// GitHub: weekly contribution totals for the last year, public repos and stars.
export async function fetchGitHub({ login, token, fetchImpl = fetch }) {
  if (!token) throw new Error('GITHUB_TOKEN is not set');
  const query = `query($login: String!, $after: String) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks { firstDay contributionDays { contributionCount } }
        }
      }
      repositories(ownerAffiliations: OWNER, privacy: PUBLIC, first: 100, after: $after) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes { stargazerCount }
      }
    }
  }`;
  let after = null;
  let calendar = null;
  let publicRepos = 0;
  let stars = 0;
  for (let page = 0; page < 10; page++) {
    const body = await getJson(fetchImpl, 'https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': UA,
      },
      body: JSON.stringify({ query, variables: { login, after } }),
    });
    if (body.errors?.length) throw new Error(`GitHub GraphQL: ${body.errors[0].message}`);
    const user = body.data?.user;
    if (!user) throw new Error(`GitHub user "${login}" not found`);
    calendar ??= user.contributionsCollection.contributionCalendar;
    publicRepos = user.repositories.totalCount;
    stars += user.repositories.nodes.reduce((sum, n) => sum + n.stargazerCount, 0);
    if (!user.repositories.pageInfo.hasNextPage) break;
    after = user.repositories.pageInfo.endCursor;
  }
  const weeks = calendar.weeks.map((w) => ({
    start: w.firstDay,
    count: w.contributionDays.reduce((sum, d) => sum + d.contributionCount, 0),
  }));
  if (weeks.length < 50 || weeks.some((w) => !isCount(w.count) || !/^\d{4}-\d{2}-\d{2}$/.test(w.start))) {
    throw new Error('GitHub returned an unexpected contribution calendar');
  }
  assertCounts({ total: calendar.totalContributions, publicRepos, stars }, 'GitHub');
  return { contributions: { total: calendar.totalContributions, weeks }, publicRepos, stars };
}

// LeetCode: accepted problems by difficulty and total submissions.
export async function fetchLeetCode({ username, fetchImpl = fetch }) {
  const body = await getJson(fetchImpl, 'https://leetcode.com/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Referer: 'https://leetcode.com',
      'User-Agent': UA,
    },
    body: JSON.stringify({
      query: `query($u: String!) { matchedUser(username: $u) { submitStatsGlobal {
        acSubmissionNum { difficulty count }
        totalSubmissionNum { difficulty submissions }
      } } }`,
      variables: { u: username },
    }),
  });
  const stats = body.data?.matchedUser?.submitStatsGlobal;
  if (!stats) throw new Error(`LeetCode user "${username}" not found`);
  const solved = Object.fromEntries(
    stats.acSubmissionNum.map((row) => [row.difficulty.toLowerCase(), row.count]),
  );
  const submissions = stats.totalSubmissionNum.find((row) => row.difficulty === 'All')?.submissions;
  const result = {
    solved: solved.all,
    easy: solved.easy,
    medium: solved.medium,
    hard: solved.hard,
    submissions,
  };
  assertCounts(result, 'LeetCode');
  if (result.easy + result.medium + result.hard !== result.solved) {
    throw new Error('LeetCode: difficulty counts do not add up');
  }
  return result;
}

// Codeforces: number of distinct problems with an accepted verdict.
export async function fetchCodeforces({ handle, fetchImpl = fetch }) {
  const url = `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}`;
  const body = await getJson(fetchImpl, url, { headers: { 'User-Agent': UA } });
  if (body.status !== 'OK' || !Array.isArray(body.result)) {
    throw new Error(`Codeforces: ${body.comment ?? 'unexpected response'}`);
  }
  const solved = new Set(
    body.result
      .filter((s) => s.verdict === 'OK' && s.problem)
      .map((s) => `${s.problem.contestId ?? s.problem.problemsetName}/${s.problem.index}`),
  );
  return assertCounts({ solved: solved.size }, 'Codeforces');
}

// CodeChef has no public API. Best effort: read the rating from the profile page. Returns null
// (not an error) when the page has no rating, so the caller can fall back to verified data.
export async function fetchCodeChef({ handle, fetchImpl = fetch }) {
  const url = `https://www.codechef.com/users/${encodeURIComponent(handle)}`;
  const res = await fetchImpl(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; profile-stats)' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from www.codechef.com`);
  return parseCodeChef(await res.text());
}

export function parseCodeChef(html) {
  const rating = html.match(/class="rating-number"[^>]*>\s*(\d{3,4})/)?.[1];
  if (!rating) return null;
  const highest = html.match(/Highest Rating\s*(?:<[^>]*>\s*)*(\d{3,4})/)?.[1];
  const stars = html.match(/class="rating"[^>]*>\s*(\d)\s*(?:&#9733;|★)/)?.[1];
  return {
    rating: Number(rating),
    highest: highest ? Number(highest) : null,
    stars: stars ? Number(stars) : null,
  };
}

// Runs every fetcher and merges with the previous run and hand-verified values.
// Each source ends up as one of:
//   ok      fresh data from this run
//   stale   this run failed; showing the last good value (with its date)
//   manual  no live data; showing a verified value from profile/manual-stats.json
//   missing nothing to show
export async function collectStats({ fetchers, prev = null, manual = {}, now = new Date() }) {
  const names = Object.keys(fetchers);
  const settled = await Promise.allSettled(names.map((name) => fetchers[name]()));
  const sources = {};
  names.forEach((name, i) => {
    const { status, value, reason } = settled[i];
    const previous = prev?.sources?.[name];
    const lastGood = previous && ['ok', 'stale'].includes(previous.status) ? previous : null;
    if (status === 'fulfilled' && value != null) {
      sources[name] = { status: 'ok', fetchedAt: now.toISOString(), data: value };
    } else if (lastGood) {
      sources[name] = {
        status: 'stale',
        fetchedAt: lastGood.fetchedAt,
        data: lastGood.data,
        error: errorText(reason),
      };
    } else if (manual[name]) {
      sources[name] = { status: 'manual', fetchedAt: null, data: manual[name], error: errorText(reason) };
    } else {
      sources[name] = { status: 'missing', fetchedAt: null, data: null, error: errorText(reason) };
    }
    if (sources[name].error === undefined) delete sources[name].error;
  });
  return { generatedAt: now.toISOString(), sources };
}

function errorText(reason) {
  if (reason === undefined) return 'no data on the page';
  return String(reason?.message ?? reason).slice(0, 200);
}
