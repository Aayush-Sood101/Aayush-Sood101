import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CARDINALITIES,
  LIMITS,
  cleanDescription,
  cleanIdentifier,
  cleanLabel,
  normalizeModel,
  toMermaid,
} from '../scripts/lib/er.mjs';

const library = {
  entities: [
    { name: 'Member', attributes: [
      { name: 'id', type: 'int', key: 'PK' },
      { name: 'full_name', type: 'string', key: 'none' },
      { name: 'email', type: 'string', key: 'UK' },
    ] },
    { name: 'Book', attributes: [
      { name: 'id', type: 'int', key: 'PK' },
      { name: 'title', type: 'string', key: 'none' },
    ] },
    { name: 'Loan', attributes: [
      { name: 'id', type: 'int', key: 'PK' },
      { name: 'member_id', type: 'int', key: 'FK' },
      { name: 'book_id', type: 'int', key: 'FK' },
      { name: 'due_on', type: 'date', key: 'none' },
    ] },
  ],
  relationships: [
    { from: 'Member', to: 'Loan', cardinality: 'one-to-many', label: 'borrows' },
    { from: 'Book', to: 'Loan', cardinality: 'one-to-many', label: 'is lent in' },
  ],
};

test('a clean model becomes the expected Mermaid erDiagram', () => {
  assert.equal(
    toMermaid(normalizeModel(library)),
    [
      'erDiagram',
      '  Member ||--o{ Loan : "borrows"',
      '  Book ||--o{ Loan : "is lent in"',
      '  Member {',
      '    int id PK',
      '    string full_name',
      '    string email UK',
      '  }',
      '  Book {',
      '    int id PK',
      '    string title',
      '  }',
      '  Loan {',
      '    int id PK',
      '    int member_id FK',
      '    int book_id FK',
      '    date due_on',
      '  }',
    ].join('\n'),
  );
});

test('identifiers are reduced to letters, digits and underscores', () => {
  assert.equal(cleanIdentifier('Order Item'), 'Order_Item');
  assert.equal(cleanIdentifier('  }\n%%{init}%% `x`'), 'init_x');
  assert.equal(cleanIdentifier('<script>alert(1)</script>'), 'script_alert_1_script');
  assert.equal(cleanIdentifier('2fa_codes'), 'E_2fa_codes');
  assert.equal(cleanIdentifier('Café'), 'Cafe');
  assert.equal(cleanIdentifier('end', { entity: true }), 'end_t');
  assert.equal(cleanIdentifier('title'), 'title', 'column names may use Mermaid keywords');
  assert.equal(cleanIdentifier('subgraph', { entity: true }), 'subgraph_t');
  assert.equal(cleanIdentifier('PK'), 'PK_col', 'PK/FK/UK cannot be column names');
  assert.equal(cleanIdentifier('pk', { entity: true }), 'pk', 'but they are fine as entity names');
  assert.equal(cleanIdentifier('!!!'), '');
  assert.ok(cleanIdentifier('x'.repeat(200)).length <= LIMITS.name);
});

test('labels cannot break out of their quotes', () => {
  assert.equal(cleanLabel('owns" } \n erDiagram A ||--|| B : "x'), 'owns erDiagram A B x');
  assert.equal(cleanLabel(''), 'has');
  assert.ok(cleanLabel('a'.repeat(100)).length <= LIMITS.label);
});

test('hostile model output renders as inert Mermaid', () => {
  const hostile = {
    entities: [
      { name: 'User}\n  style User fill:#f00', attributes: [{ name: 'id"; DROP', type: 'int); --', key: 'PK' }] },
      { name: '`Post`', attributes: [{ name: '<img src=x onerror=alert(1)>', type: 'string', key: 'sneaky' }] },
    ],
    relationships: [{ from: 'User}\n  style User fill:#f00', to: '`Post`', cardinality: 'one-to-many', label: '"]; click User call alert()' }],
  };
  const out = toMermaid(normalizeModel(hostile));
  for (const line of out.split('\n').slice(1)) {
    assert.match(line, /^ {2}(?:[A-Za-z][A-Za-z0-9_]* (?:[|}][|o]--[|o][|{] [A-Za-z][A-Za-z0-9_]* : "[A-Za-z0-9 _]+"|\{)|\}| {2}[a-z]+ [A-Za-z][A-Za-z0-9_]*(?: PK| FK| UK)?)$/, line);
  }
  assert.match(out, /^[A-Za-z0-9_ {}|o:"\n-]+$/, 'only Mermaid syntax characters survive');
  assert.doesNotMatch(out, /^\s*(style|click|classDef|%%)/m, 'no directive can start a line');
});

test('size limits, duplicates and unknown values are handled', () => {
  const many = {
    entities: Array.from({ length: 20 }, (_, i) => ({
      name: `T${i}`,
      attributes: Array.from({ length: 20 }, (_, j) => ({ name: `c${j}`, type: 'weird', key: 'none' })),
    })).concat([{ name: 'T0', attributes: [] }]),
    relationships: [
      { from: 'T0', to: 'T1', cardinality: 'one-to-many', label: 'x' },
      { from: 'T0', to: 'T1', cardinality: 'one-to-many', label: 'dup' },
      { from: 'T0', to: 'Nope', cardinality: 'one-to-many', label: 'x' },
      { from: 'T0', to: 'T1', cardinality: 'sometimes', label: 'x' },
    ],
  };
  const model = normalizeModel(many);
  assert.equal(model.entities.length, LIMITS.entities);
  assert.ok(model.entities.every((e) => e.attributes.length === LIMITS.attributes));
  assert.ok(model.entities.every((e) => e.attributes.every((a) => a.type === 'string' && a.key === null)));
  assert.equal(model.relationships.length, 1);
});

test('entities without attributes get an id so the diagram still renders', () => {
  const model = normalizeModel({ entities: [{ name: 'Tag', attributes: [] }], relationships: [] });
  assert.deepEqual(model.entities[0].attributes, [{ name: 'id', type: 'int', key: 'PK' }]);
});

test('unusable models are rejected', () => {
  assert.throws(() => normalizeModel(null), /entities/);
  assert.throws(() => normalizeModel({ entities: 'x' }), /entities/);
  assert.throws(() => normalizeModel({ entities: [{ name: '***' }] }), /no usable entities/);
});

test('every cardinality maps to valid Mermaid syntax', () => {
  for (const symbol of Object.values(CARDINALITIES)) assert.match(symbol, /^[|}][|o]--[|o][|{]$/);
});

test('descriptions are trimmed and length-checked', () => {
  assert.equal(cleanDescription('  a gym with members and classes \r\n'), 'a gym with members and classes');
  assert.throws(() => cleanDescription('hi'), /at least/);
  assert.throws(() => cleanDescription('x'.repeat(501)), /under 500/);
  assert.equal(cleanDescription('a\u0000 blog with posts'), 'a blog with posts');
});
