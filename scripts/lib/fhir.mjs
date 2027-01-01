// FHIR helpers: schema validation (tests/CI) and compact JSON rendering (README).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import Ajv from 'ajv';

const require = createRequire(import.meta.url);

export function loadFhirValidator(schemaPath, resourceType = 'Practitioner') {
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
  // The HL7 schema declares draft-06 but still uses the draft-04 `id` keyword at its root.
  const { id, ...rest } = schema;
  const ajv = new Ajv({ strict: false, allErrors: true, unicodeRegExp: false });
  ajv.addMetaSchema(require('ajv/dist/refs/json-schema-draft-06.json'));
  ajv.addSchema({ ...rest, $id: id });
  const validate = ajv.compile({ $ref: `${id}#/definitions/${resourceType}` });
  return (resource) => {
    const ok = validate(resource);
    return {
      ok,
      errors: ok ? [] : validate.errors.map((e) => `${e.instancePath || '/'} ${e.message}`),
    };
  };
}

// Like JSON.stringify(value, null, 2), but arrays and objects that fit on one line stay on one
// line, so the README block reads like hand-written JSON rather than a 90-line dump.
export function compactJson(value, { width = 78, indent = 2 } = {}) {
  function inline(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return `[${v.map(inline).join(', ')}]`;
    const entries = Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`);
    return entries.length ? `{ ${entries.join(', ')} }` : '{}';
  }
  function render(v, depth) {
    const flat = inline(v);
    const pad = ' '.repeat(depth * indent);
    if (v === null || typeof v !== 'object' || pad.length + flat.length <= width) return flat;
    const inner = ' '.repeat((depth + 1) * indent);
    if (Array.isArray(v)) {
      return `[\n${v.map((x) => inner + render(x, depth + 1)).join(',\n')}\n${pad}]`;
    }
    const entries = Object.entries(v).map(
      ([k, x]) => `${inner}${JSON.stringify(k)}: ${render(x, depth + 1)}`,
    );
    return `{\n${entries.join(',\n')}\n${pad}}`;
  }
  return render(value, 0);
}
