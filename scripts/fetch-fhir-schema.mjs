// Downloads the official HL7 FHIR R4 JSON schema into .cache/ (once) so tests can validate
// profile/practitioner.json against it. Usage: node scripts/fetch-fhir-schema.mjs [--force]
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const FHIR_SCHEMA_URL = 'https://hl7.org/fhir/R4/fhir.schema.json';
export const FHIR_SCHEMA_PATH = fileURLToPath(
  new URL('../.cache/fhir.schema.json', import.meta.url),
);

async function exists(path) {
  try {
    return (await stat(path)).size > 0;
  } catch {
    return false;
  }
}

async function main() {
  const force = process.argv.includes('--force');
  if (!force && (await exists(FHIR_SCHEMA_PATH))) {
    console.log(`FHIR schema already cached at ${FHIR_SCHEMA_PATH}`);
    return;
  }
  const res = await fetch(FHIR_SCHEMA_URL, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Downloading ${FHIR_SCHEMA_URL} failed: HTTP ${res.status}`);
  const text = await res.text();
  const schema = JSON.parse(text);
  if (schema.id !== 'http://hl7.org/fhir/json-schema/4.0' || !schema.definitions?.Practitioner) {
    throw new Error('Downloaded file does not look like the FHIR R4 JSON schema');
  }
  await mkdir(new URL('../.cache/', import.meta.url), { recursive: true });
  await writeFile(FHIR_SCHEMA_PATH, text);
  console.log(`Saved FHIR R4 schema (${(text.length / 1e6).toFixed(1)} MB) to ${FHIR_SCHEMA_PATH}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
