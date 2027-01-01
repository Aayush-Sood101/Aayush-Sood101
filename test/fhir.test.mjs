import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compactJson, loadFhirValidator } from '../scripts/lib/fhir.mjs';

const schemaPath = fileURLToPath(new URL('../.cache/fhir.schema.json', import.meta.url));
const practitioner = JSON.parse(
  readFileSync(new URL('../profile/practitioner.json', import.meta.url), 'utf8'),
);
const haveSchema = existsSync(schemaPath);
const skip = haveSchema
  ? false
  : 'FHIR schema not cached; run `npm run fetch:fhir-schema` (CI sets REQUIRE_FHIR_SCHEMA=1)';

test('FHIR schema is available when CI requires it', () => {
  if (process.env.REQUIRE_FHIR_SCHEMA === '1') assert.ok(haveSchema, skip || '');
});

test('profile/practitioner.json is a valid FHIR R4 Practitioner', { skip }, () => {
  const validate = loadFhirValidator(schemaPath);
  const result = validate(practitioner);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
});

test('the validator rejects broken resources', { skip }, () => {
  const validate = loadFhirValidator(schemaPath);
  const bad = structuredClone(practitioner);
  bad.gender = 'robot';
  bad.telecom[0].system = 'pigeon';
  bad.notAField = true;
  const result = validate(bad);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.startsWith('/gender')));
  assert.ok(result.errors.some((e) => e.startsWith('/telecom/0/system')));
});

test('the resource keeps the facts the README relies on', () => {
  const vit = practitioner.qualification.find((q) => q.issuer?.display?.includes('Vellore'));
  assert.equal(vit.extension[0].valueDecimal, 9.72);
  const optum = practitioner.qualification.find((q) => q.issuer?.display?.includes('Optum'));
  assert.deepEqual(optum.period, { start: '2026-06', end: '2026-08-07' });
  assert.ok(!JSON.stringify(practitioner).includes('9882715895'), 'no phone number');
});

test('compactJson round-trips and keeps short values on one line', () => {
  const text = compactJson(practitioner);
  assert.deepEqual(JSON.parse(text), practitioner);
  assert.ok(text.includes('{ "system": "email", "value": "aayushsoodhp@gmail.com" }'));
  assert.ok(text.includes('"urn:ietf:bcp:47"'), 'string values must be left untouched');
  for (const line of text.split('\n')) assert.ok(line.length <= 90, `line too long: ${line}`);
});

test('compactJson escapes strings and handles empty containers', () => {
  const value = { a: 'x "y" : , z', b: [], c: {}, d: [1, null, true] };
  assert.deepEqual(JSON.parse(compactJson(value)), value);
  assert.equal(compactJson({ a: [] }), '{ "a": [] }');
});
