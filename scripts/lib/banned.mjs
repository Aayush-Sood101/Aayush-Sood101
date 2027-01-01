// Words that must never appear in anything this repo publishes (the README, generated images,
// guestbook replies, repo descriptions). They are stored as SHA-256 hashes of the lowercased
// term, so this public file doesn't name them either. To add a term, append
// [term.length, sha256(term.toLowerCase())].
import { createHash } from 'node:crypto';

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// Former employers/orgs, a dropped project, a stale CGPA and an old placeholder line.
const README_TERMS = Object.freeze([
  [10, '5de4d384007bf9c50108ea0d46fd20acbf0fd13f8b48ee042d9976c09265763c'],
  [8, 'aa707ec2c508b427d0e0c197fe276742f916c2c163f9fa9403fcfcd843695fb6'],
  [8, '0937aed639ced69e33627bc30465318c5bc5396871d4fc84ec86b5cfb2a02b71'],
  [10, '1419ba057fc1e37f960aa7a47b9f36925472312d62ed337a79f09b344cabe37a'],
  [8, 'f33ca1d2141264c39446699780a5023ffd5310bc26f6a60c4d00238e9f8b9210'],
  [4, '33ccca17ba7d0183afcdf22038b0262fbe0e43c3986a58fb6b42d380207995be'],
  [23, '8cdff0ac13e4d7ce581b47d1ca35ff7c1bbc7d85ce0623a67327af5bfbeb64d9'],
]);

// Repo metadata may name real repos (one is a legal-tech project), so only the orgs are banned.
const METADATA_TERMS = Object.freeze(README_TERMS.slice(0, 4));

function findHashed(text, terms) {
  const lower = String(text).toLowerCase();
  for (const [length, hash] of terms) {
    for (let i = 0; i + length <= lower.length; i++) {
      if (sha256(lower.slice(i, i + length)) === hash) return lower.slice(i, i + length);
    }
  }
  return null;
}

export const findBannedTerm = (text) => findHashed(text, README_TERMS);
export const findBannedMetadataTerm = (text) => findHashed(text, METADATA_TERMS);
