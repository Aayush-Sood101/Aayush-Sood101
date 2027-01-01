// Helpers for rewriting generated sections of the README in place.
// A section is everything between `<!-- NAME:START -->` and `<!-- NAME:END -->`.

function markers(name) {
  if (!/^[A-Z][A-Z0-9_]*$/.test(name)) {
    throw new Error(`Invalid section name "${name}"`);
  }
  return { start: `<!-- ${name}:START -->`, end: `<!-- ${name}:END -->` };
}

function countOf(haystack, needle) {
  return haystack.split(needle).length - 1;
}

export function replaceSection(markdown, name, content) {
  const { start, end } = markers(name);
  const starts = countOf(markdown, start);
  const ends = countOf(markdown, end);
  if (starts !== 1 || ends !== 1) {
    throw new Error(
      `Section ${name} needs exactly one START and one END marker (found ${starts} and ${ends})`,
    );
  }
  const from = markdown.indexOf(start);
  const to = markdown.indexOf(end);
  if (from > to) throw new Error(`Section ${name}: END comes before START`);

  const body = String(content).trim();
  const inner = body ? `\n${body}\n` : '\n';
  return markdown.slice(0, from + start.length) + inner + markdown.slice(to);
}

export function readSection(markdown, name) {
  const { start, end } = markers(name);
  const from = markdown.indexOf(start);
  const to = markdown.indexOf(end);
  if (from === -1 || to === -1 || from > to) return null;
  return markdown.slice(from + start.length, to).trim();
}

// Wraps text in a fenced code block whose fence is longer than any backtick run inside it.
export function codeBlock(text, lang = '') {
  const longest = Math.max(2, ...[...String(text).matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}${lang}\n${String(text).replace(/\s+$/, '')}\n${fence}`;
}
