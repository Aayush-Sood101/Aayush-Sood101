// Prints a Mermaid ER diagram for a plain-English description.
// Usage: GEMINI_API_KEY=... [GEMINI_API_BASE=developer|vertex] [GEMINI_MODEL=...] \
//          node scripts/er-cli.mjs "a library where members borrow books"
import { fileURLToPath } from 'node:url';
import { describeToDiagram, geminiOptionsFromEnv } from './lib/diagram.mjs';

async function main() {
  const description = process.argv.slice(2).join(' ');
  if (!description) {
    console.error('Usage: node scripts/er-cli.mjs "<describe your app>"');
    process.exit(2);
  }
  const result = await describeToDiagram(description, geminiOptionsFromEnv());
  console.log(result.mermaid);
  console.error(
    `${result.model.entities.length} entities, ${result.model.relationships.length} relationships, ${result.ms} ms`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}
