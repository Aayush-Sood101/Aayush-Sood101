// One call from description to diagram: validate input, ask Gemini, clean the answer.
import { RESPONSE_SCHEMA, SYSTEM_PROMPT, cleanDescription, normalizeModel, toMermaid } from './er.mjs';
import { DEFAULT_MODEL, generateJson } from './gemini.mjs';

export function geminiOptionsFromEnv(env = process.env) {
  return {
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL || DEFAULT_MODEL,
    base: env.GEMINI_API_BASE || 'developer',
  };
}

export async function describeToDiagram(description, options) {
  const prompt = cleanDescription(description);
  const started = Date.now();
  const raw = await generateJson({
    ...options,
    system: SYSTEM_PROMPT,
    prompt,
    schema: RESPONSE_SCHEMA,
  });
  const model = normalizeModel(raw);
  return { prompt, model, mermaid: toMermaid(model), ms: Date.now() - started };
}
