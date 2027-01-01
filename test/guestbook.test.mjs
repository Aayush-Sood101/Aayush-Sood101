import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LIMITS,
  decodePayload,
  encodePayload,
  failureReply,
  neutralizeMentions,
  parseIssueForm,
  publicReason,
  rateLimitDecision,
  renderShowcase,
  successReply,
} from '../scripts/lib/guestbook.mjs';
import { answerIssue } from '../scripts/guestbook.mjs';
import { collectShowcase } from '../scripts/guestbook-showcase.mjs';
import { normalizeModel } from '../scripts/lib/er.mjs';

const now = new Date('2027-01-02T12:00:00Z');
const hoursAgo = (h) => new Date(now.getTime() - h * 3600_000).toISOString();
const issue = (number, login, h, answered = true) => ({
  number,
  user: { login },
  created_at: hoursAgo(h),
  labels: [{ name: 'laymandb' }, ...(answered ? [{ name: 'answered' }] : [])],
});
const model = normalizeModel({
  entities: [
    { name: 'Author', attributes: [{ name: 'id', type: 'int', key: 'PK' }] },
    { name: 'Post', attributes: [{ name: 'id', type: 'int', key: 'PK' }, { name: 'author_id', type: 'int', key: 'FK' }] },
  ],
  relationships: [{ from: 'Author', to: 'Post', cardinality: 'one-to-many', label: 'writes' }],
});

test('parseIssueForm reads the description field', () => {
  const body = '### Describe your app in plain English\n\nA blog with posts\nand comments.\n\n### Other\n\nx';
  assert.equal(parseIssueForm(body), 'A blog with posts\nand comments.');
  assert.equal(parseIssueForm('### Describe your app in plain English\r\n\r\nA gym'), 'A gym');
  assert.equal(parseIssueForm('### Describe your app in plain English\n\n_No response_'), '');
  assert.equal(parseIssueForm('free-form text'), '');
  assert.equal(parseIssueForm(null), '');
});

test('one answered request per person per day', () => {
  const issues = [issue(1, 'visitor', 3), issue(2, 'visitor', 0)];
  assert.equal(rateLimitDecision({ issues, number: 2, author: 'visitor', owner: 'me', now }).allowed, false);
  assert.equal(rateLimitDecision({ issues, number: 2, author: 'Other', owner: 'me', now }).allowed, true);
  const old = [issue(1, 'visitor', 25), issue(2, 'visitor', 0)];
  assert.equal(rateLimitDecision({ issues: old, number: 2, author: 'visitor', owner: 'me', now }).allowed, true);
  const unanswered = [issue(1, 'visitor', 1, false)];
  assert.equal(rateLimitDecision({ issues: unanswered, number: 2, author: 'visitor', owner: 'me', now }).allowed, true);
});

test('the owner skips the per-person limit but not the daily cap', () => {
  const mine = [issue(1, 'Me', 1)];
  assert.equal(rateLimitDecision({ issues: mine, number: 2, author: 'me', owner: 'Me', now }).allowed, true);
  const busy = Array.from({ length: LIMITS.totalPerDay }, (_, i) => issue(i + 10, `u${i}`, 2));
  const d = rateLimitDecision({ issues: busy, number: 99, author: 'me', owner: 'me', now });
  assert.equal(d.allowed, false);
  assert.match(d.reason, /daily limit/);
});

test('mentions are neutralized and logins cleaned in replies', () => {
  assert.equal(neutralizeMentions('hi @torvalds'), 'hi @\u200dtorvalds');
  const reply = successReply({ author: 'vis<itor>', model, modelName: 'gemini-2.5-flash' });
  assert.match(reply, /^Here's a first draft of the schema, @visitor\./);
  assert.match(reply, /```mermaid\nerDiagram\n {2}Author \|\|--o\{ Post : "writes"/);
  assert.match(reply, /<!-- er-json:v1 [A-Za-z0-9+/=]+ -->$/);
  assert.match(failureReply({ author: 'v', reason: 'Nope @x' }), /Nope @\u200dx/);
});

test('payloads round-trip and are re-validated when read back', () => {
  const body = `text\n<!-- er-json:v1 ${encodePayload(model, { author: 'visitor' })} -->`;
  assert.deepEqual(decodePayload(body), { author: 'visitor', model });
  const evil = { entities: [{ name: 'X}\nstyle', attributes: [] }], relationships: [] };
  const decoded = decodePayload(`<!-- er-json:v1 ${Buffer.from(JSON.stringify({ model: evil })).toString('base64')} -->`);
  assert.equal(decoded.model.entities[0].name, 'X_style');
  assert.equal(decodePayload('<!-- er-json:v1 bm90IGpzb24= -->'), null);
  assert.equal(decodePayload('no payload'), null);
});

test('only our own validation messages reach visitors', () => {
  assert.equal(publicReason(new Error('Please keep the description under 500 characters.')), 'Please keep the description under 500 characters.');
  assert.match(publicReason(new Error('Gemini returned HTTP 403: API key not valid')), /did not return a usable schema/);
});

test('the showcase renders 0 to 3 entries, newest open', () => {
  assert.match(renderShowcase([]), /No diagrams showcased yet/);
  const entries = [1, 2, 3, 4].map((n) => ({ number: n, author: `user${n}`, model }));
  const out = renderShowcase(entries);
  assert.equal((out.match(/<details/g) ?? []).length, 3);
  assert.equal((out.match(/<details open>/g) ?? []).length, 1);
  assert.match(out, /@user1<\/b> asked for 2 tables: Author, Post/);
  assert.doesNotMatch(out, /user4/);
  assert.equal(renderShowcase(entries), out, 'idempotent');
  assert.match(renderShowcase([{ number: 5, author: '<img src=x>', model }]), /@imgsrcx/);
});

function fakeGitHub(issues) {
  const calls = [];
  return {
    calls,
    get: async (path) => (calls.push(['GET', path]), issues),
    post: async (path, body) => (calls.push(['POST', path, body]), {}),
    patch: async (path, body) => (calls.push(['PATCH', path, body]), {}),
  };
}
const env = {
  REPO: 'me/me',
  OWNER: 'me',
  ISSUE_NUMBER: '7',
  ISSUE_AUTHOR: 'visitor',
  ISSUE_BODY: '### Describe your app in plain English\n\nA blog with authors and posts.',
  GEMINI_API_KEY: 'k',
};

test('answerIssue replies, labels and closes on success', async () => {
  const gh = fakeGitHub([]);
  let seen;
  const diagram = async (text) => ((seen = text), { model, ms: 900 });
  assert.equal(await answerIssue({ env, gh, now, diagram }), 'answered');
  assert.equal(seen, 'A blog with authors and posts.');
  const [, comment, label, close] = gh.calls;
  assert.equal(comment[1], '/repos/me/me/issues/7/comments');
  assert.match(comment[2].body, /```mermaid/);
  assert.deepEqual(label[2], { labels: ['answered'] });
  assert.deepEqual(close[2], { state: 'closed', state_reason: 'completed' });
});

test('answerIssue explains failures and rate limits, then closes without the answered label', async () => {
  const failing = fakeGitHub([]);
  const broken = async () => { throw new Error('Gemini returned HTTP 500'); };
  assert.equal(await answerIssue({ env, gh: failing, now, diagram: broken }), 'failed');
  assert.match(failing.calls[1][2].body, /couldn't draw a diagram/);
  assert.ok(!failing.calls.some(([, path]) => path.endsWith('/labels')));
  assert.deepEqual(failing.calls.at(-1)[2], { state: 'closed', state_reason: 'not_planned' });

  const limited = fakeGitHub([issue(3, 'visitor', 2)]);
  const never = async () => assert.fail('must not call Gemini when rate-limited');
  assert.equal(await answerIssue({ env, gh: limited, now, diagram: never }), 'rate-limited');
  assert.match(limited.calls[1][2].body, /one request per person per day/);

  await assert.rejects(answerIssue({ env: { ...env, REPO: 'bad repo' }, gh: limited }), /REPO/);
});

test('collectShowcase reads only bot payloads, newest issues first', async () => {
  const good = `ok\n<!-- er-json:v1 ${encodePayload(model, { author: 'visitor' })} -->`;
  const gh = {
    get: async (path) => {
      if (path.includes('labels=showcase')) return [{ number: 9, user: { login: 'visitor' } }, { number: 8, user: { login: 'x' } }];
      if (path.includes('/issues/9/')) return [{ user: { login: 'visitor' }, body: good }, { user: { login: 'github-actions[bot]' }, body: good }];
      return [{ user: { login: 'x' }, body: good }];
    },
  };
  const entries = await collectShowcase({ gh, repo: 'me/me' });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].number, 9);
  assert.equal(entries[0].author, 'visitor');
});
