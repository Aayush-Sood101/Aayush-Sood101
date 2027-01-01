// Minimal Gemini `generateContent` client for structured (JSON-schema) output.
// The API key travels only in the x-goog-api-key header. Nothing here logs URLs, headers or keys.

export const ENDPOINTS = Object.freeze({
  // Gemini Developer API (AI Studio keys)
  developer: (model) =>
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
  // Vertex AI in express mode (Google Cloud API keys)
  vertex: (model) =>
    `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent`,
});

export const DEFAULT_MODEL = 'gemini-2.5-flash';

export class GeminiError extends Error {
  constructor(message, { status = null, retryable = false } = {}) {
    super(message);
    this.name = 'GeminiError';
    this.status = status;
    this.retryable = retryable;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function generateJson({
  apiKey,
  system,
  prompt,
  schema,
  model = DEFAULT_MODEL,
  base = 'developer',
  timeoutMs = 30_000,
  retries = 1,
  fetchImpl = fetch,
}) {
  if (!apiKey) throw new GeminiError('GEMINI_API_KEY is not set');
  const endpoint = ENDPOINTS[base];
  if (!endpoint) throw new GeminiError(`Unknown Gemini API base "${base}"`);

  const generationConfig = {
    responseMimeType: 'application/json',
    responseSchema: schema,
    temperature: 0.2,
    maxOutputTokens: 4096,
  };
  // Flash models can skip "thinking", which cuts latency a lot for a task this small.
  if (/flash/i.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };

  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig,
  });

  for (let attempt = 0; ; attempt++) {
    try {
      return await requestOnce({ url: endpoint(model), apiKey, body, timeoutMs, fetchImpl });
    } catch (err) {
      const retryable = err instanceof GeminiError ? err.retryable : true;
      if (!retryable || attempt >= retries) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
}

async function requestOnce({ url, apiKey, body, timeoutMs, fetchImpl }) {
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new GeminiError(timedOut ? 'Gemini did not answer in time' : 'Could not reach Gemini', {
      retryable: true,
    });
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    // handled below
  }
  if (!res.ok) {
    const detail = typeof payload?.error?.message === 'string' ? payload.error.message.slice(0, 200) : '';
    throw new GeminiError(`Gemini returned HTTP ${res.status}${detail ? `: ${detail}` : ''}`, {
      status: res.status,
      retryable: res.status === 429 || res.status >= 500,
    });
  }

  const candidate = payload?.candidates?.[0];
  if (!candidate) {
    const reason = payload?.promptFeedback?.blockReason;
    throw new GeminiError(reason ? `Gemini blocked the request (${reason})` : 'Gemini returned no answer');
  }
  if (candidate.finishReason && !['STOP', 'MAX_TOKENS'].includes(candidate.finishReason)) {
    throw new GeminiError(`Gemini stopped early (${candidate.finishReason})`);
  }
  const text = (candidate.content?.parts ?? []).map((p) => p.text ?? '').join('');
  try {
    return JSON.parse(text);
  } catch {
    throw new GeminiError('Gemini returned text that is not valid JSON', { retryable: true });
  }
}
