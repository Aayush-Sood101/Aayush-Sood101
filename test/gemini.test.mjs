import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENDPOINTS, GeminiError, generateJson } from '../scripts/lib/gemini.mjs';
import { describeToDiagram } from '../scripts/lib/diagram.mjs';

function respond(status, payload) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}
const answer = (obj, finishReason = 'STOP') =>
  respond(200, { candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify(obj) }] } }] });

const base = { apiKey: 'k3y', system: 's', prompt: 'p', schema: {}, retries: 0 };

test('sends the key in a header, never in the URL, and parses JSON output', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return answer({ ok: true });
  };
  assert.deepEqual(await generateJson({ ...base, fetchImpl }), { ok: true });
  assert.equal(calls[0].url, ENDPOINTS.developer('gemini-2.5-flash'));
  assert.ok(!calls[0].url.includes('k3y'));
  assert.equal(calls[0].init.headers['x-goog-api-key'], 'k3y');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingBudget: 0 });
  assert.equal(body.contents[0].parts[0].text, 'p');
});

test('supports the Vertex AI express endpoint', async () => {
  let seen;
  await generateJson({ ...base, base: 'vertex', fetchImpl: async (url) => ((seen = url), answer({})) });
  assert.equal(seen, 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent');
  await assert.rejects(generateJson({ ...base, base: 'nope' }), /Unknown Gemini API base/);
});

test('missing key, HTTP errors, blocks and bad JSON become GeminiErrors', async () => {
  await assert.rejects(generateJson({ ...base, apiKey: '' }), /GEMINI_API_KEY/);
  await assert.rejects(
    generateJson({ ...base, fetchImpl: async () => respond(403, { error: { message: 'API key not valid' } }) }),
    (err) => err instanceof GeminiError && err.status === 403 && /API key not valid/.test(err.message),
  );
  await assert.rejects(
    generateJson({ ...base, fetchImpl: async () => respond(200, { promptFeedback: { blockReason: 'SAFETY' } }) }),
    /blocked the request \(SAFETY\)/,
  );
  await assert.rejects(
    generateJson({ ...base, fetchImpl: async () => answer({}, 'SAFETY') }),
    /stopped early/,
  );
  await assert.rejects(
    generateJson({
      ...base,
      fetchImpl: async () => respond(200, { candidates: [{ content: { parts: [{ text: 'not json' }] } }] }),
    }),
    /not valid JSON/,
  );
});

test('timeouts and network failures are reported without leaking details', async () => {
  const timeout = async () => {
    const err = new Error('The operation was aborted due to timeout');
    err.name = 'TimeoutError';
    throw err;
  };
  await assert.rejects(generateJson({ ...base, fetchImpl: timeout }), /did not answer in time/);
  await assert.rejects(
    generateJson({ ...base, fetchImpl: async () => { throw new Error('getaddrinfo ENOTFOUND secret-host'); } }),
    (err) => /Could not reach Gemini/.test(err.message) && !err.message.includes('secret-host'),
  );
});

test('retries 429 and 5xx responses, but not 4xx', async () => {
  let n = 0;
  const flaky = async () => (++n === 1 ? respond(503, {}) : answer({ ok: 1 }));
  assert.deepEqual(await generateJson({ ...base, retries: 1, fetchImpl: flaky }), { ok: 1 });
  assert.equal(n, 2);
  let m = 0;
  const denied = async () => (m++, respond(400, {}));
  await assert.rejects(generateJson({ ...base, retries: 2, fetchImpl: denied }), /HTTP 400/);
  assert.equal(m, 1);
});

test('describeToDiagram validates input and returns clean Mermaid', async () => {
  const fetchImpl = async () =>
    answer({
      entities: [{ name: 'Post', attributes: [{ name: 'id', type: 'int', key: 'PK' }] }],
      relationships: [],
    });
  const result = await describeToDiagram('a tiny blog with posts', { apiKey: 'k', fetchImpl, retries: 0 });
  assert.equal(result.mermaid, 'erDiagram\n  Post {\n    int id PK\n  }');
  await assert.rejects(describeToDiagram('hi', { apiKey: 'k', fetchImpl }), /at least/);
});
