// Go/no-go check for the "Ask LaymanDB" guestbook: runs fixed prompts through the real Gemini
// API and reports timing, size and the Mermaid output for review.
// Usage: GEMINI_API_KEY=... node scripts/er-smoke.mjs [--probe] [--out report.json]
//   --probe  try each API base with one prompt and report which one accepts the key
import { appendFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describeToDiagram, geminiOptionsFromEnv } from './lib/diagram.mjs';
import { ENDPOINTS } from './lib/gemini.mjs';

export const PROMPTS = Object.freeze([
  'A library where members borrow books and can reserve titles that are already on loan.',
  'A hospital with doctors, patients, appointments and prescriptions.',
  'An online shop with customers, products, orders, order items and reviews.',
  'A school where teachers teach classes, students enrol in classes and get grades.',
  'A gym with members, trainers, membership plans and class bookings.',
  'A food delivery app with restaurants, menu items, customers, orders and delivery riders.',
  'A ride-hailing app where riders request trips, drivers accept them and both rate each other.',
  'A blog with authors, posts, tags and comments.',
  'A hotel with rooms, guests, bookings and payments.',
  'An event ticketing site with venues, events, ticket types and purchases.',
]);

const summaryFile = process.env.GITHUB_STEP_SUMMARY;
const summary = (text) => summaryFile && appendFileSync(summaryFile, `${text}\n`);

async function probe(options) {
  const results = [];
  for (const base of Object.keys(ENDPOINTS)) {
    try {
      const r = await describeToDiagram(PROMPTS[7], { ...options, base, retries: 0 });
      results.push({ base, ok: true, ms: r.ms, entities: r.model.entities.length });
    } catch (err) {
      results.push({ base, ok: false, error: err.message });
    }
  }
  return results;
}

async function run(options) {
  const results = [];
  for (const prompt of PROMPTS) {
    try {
      const r = await describeToDiagram(prompt, options);
      results.push({
        prompt,
        ok: true,
        ms: r.ms,
        entities: r.model.entities.length,
        relationships: r.model.relationships.length,
        mermaid: r.mermaid,
      });
    } catch (err) {
      results.push({ prompt, ok: false, error: err.message });
    }
  }
  return results;
}

async function main() {
  const options = geminiOptionsFromEnv();
  const outIndex = process.argv.indexOf('--out');
  const out = outIndex === -1 ? null : process.argv[outIndex + 1];

  if (process.argv.includes('--probe')) {
    const results = await probe(options);
    console.log(JSON.stringify(results, null, 2));
    summary(`## Gemini API probe (model ${options.model})\n\n| base | result |\n|---|---|`);
    for (const r of results) summary(`| ${r.base} | ${r.ok ? `ok, ${r.ms} ms, ${r.entities} entities` : `failed: ${r.error}`} |`);
    if (out) writeFileSync(out, JSON.stringify({ model: options.model, results }, null, 2));
    if (!results.some((r) => r.ok)) process.exit(1);
    return;
  }

  const results = await run(options);
  const passed = results.filter((r) => r.ok && r.entities >= 2 && r.relationships >= 1 && r.ms < 60_000);
  const report = { model: options.model, base: options.base, passed: passed.length, total: results.length, results };
  if (out) writeFileSync(out, JSON.stringify(report, null, 2));

  summary(`## ER smoke test: ${passed.length}/${results.length} usable (model ${options.model}, base ${options.base})\n`);
  for (const r of results) {
    summary(`### ${r.ok ? '✅' : '❌'} ${r.prompt}\n`);
    summary(r.ok ? `${r.entities} entities, ${r.relationships} relationships, ${r.ms} ms\n\n\`\`\`mermaid\n${r.mermaid}\n\`\`\`\n` : `Error: ${r.error}\n`);
  }
  for (const r of results) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${String(r.ms ?? '-').padStart(6)} ms  ${r.prompt.slice(0, 60)}${r.ok ? '' : `  (${r.error})`}`);
  }
  console.log(`${passed.length}/${results.length} usable`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}
