// Renders profile/timeline.json as `git log --graph --oneline` output.
//
// Entries are oldest first. An entry with `"branch": "<name>"` is drawn on a side lane, and an
// entry with `"merge": "<name>"` closes that branch back into the main line, like git draws a
// merged feature branch:
//
//   *   1a2b3c4 Aug 2026 merge: optum
//   |\
//   | * 5d6e7f8 Jun 2026 feat(optum): ...
//   |/
//   * 9a8b7c6 ...
import { createHash } from 'node:crypto';

export const MAX_LINE = 72;
const WHEN_WIDTH = 8;

export function shortHash(message) {
  return createHash('sha1').update(message).digest('hex').slice(0, 7);
}

function describe(entry) {
  if (typeof entry.message !== 'string' || !entry.message.trim()) {
    throw new Error('every timeline entry needs a message');
  }
  const when = (entry.when ?? '').padEnd(WHEN_WIDTH, ' ');
  const refs = entry.refs?.length ? `(${entry.refs.join(', ')}) ` : '';
  return `${shortHash(entry.message)} ${when} ${refs}${entry.message}`;
}

function checkBranches(entries) {
  entries.forEach((entry, i) => {
    if (!entry.merge) return;
    let j = i - 1;
    while (j >= 0 && entries[j].branch === entry.merge) j--;
    if (j === i - 1) throw new Error(`merge of "${entry.merge}" has no commits on that branch`);
  });
  entries.forEach((entry, i) => {
    if (!entry.branch) return;
    const next = entries[i + 1];
    if (!next || (next.branch !== entry.branch && next.merge !== entry.branch)) {
      throw new Error(`branch "${entry.branch}" must be followed by its merge commit`);
    }
  });
}

export function renderGitLog(entries) {
  if (!Array.isArray(entries) || entries.length === 0) throw new Error('timeline is empty');
  checkBranches(entries);

  const lines = ['$ git log --graph --oneline aayush'];
  let onSide = false;
  for (const entry of [...entries].reverse()) {
    if (entry.branch) {
      lines.push(`| * ${describe(entry)}`);
      onSide = true;
      continue;
    }
    if (onSide) {
      lines.push('|/');
      onSide = false;
    }
    if (entry.merge) {
      lines.push(`*   ${describe(entry)}`, '|\\');
    } else {
      lines.push(`* ${describe(entry)}`);
    }
  }
  return lines.join('\n');
}
