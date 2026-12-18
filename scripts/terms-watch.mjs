#!/usr/bin/env node
// terms-watch: fetch every Anthropic page the rules cite, then
//   1. check every quoted clause still appears word for word,
//   2. compare the watched part of each page (hash + effective date) with rules/terms-state.json,
//   3. if a stored copy from a previous run exists, print which sentences were added or removed.
// Full page copies are kept OUTSIDE the repo (default ~/.cache/tos-guard/terms, or $TOS_GUARD_TERMS_STORE),
// because the repo links to the terms rather than copying them.
//
// Exit codes: 0 nothing changed; 1 something changed or a quote is missing (review the rules); 3 a page could not be fetched.
// Flags: --update  write the new hashes/dates to rules/terms-state.json and set terms_last_checked in rules/rules.json
//                  (only after a human has reviewed the change and the rules).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { fetchText, region, effectiveDate, sha256, norm, sentenceDiff } from '../src/terms.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RULES = join(ROOT, 'rules', 'rules.json');
const STATE = join(ROOT, 'rules', 'terms-state.json');
const update = process.argv.includes('--update');
const store = process.env.TOS_GUARD_TERMS_STORE || join(homedir(), '.cache', 'tos-guard', 'terms');
const today = new Date().toISOString().slice(0, 10);

const rules = JSON.parse(readFileSync(RULES, 'utf8'));
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { sources: {} };
mkdirSync(store, { recursive: true });

let changed = 0;
let missing = 0;
let fetchErrors = 0;
const next = { checked_on: today, sources: {} };
const pages = {};

console.log(`terms-watch ${today}  (rules last checked against terms: ${rules.terms_last_checked})`);
for (const [id, src] of Object.entries(rules.sources)) {
  let text;
  try { text = await fetchText(src.url); } catch (e) {
    fetchErrors++;
    console.log(`FETCH-ERROR  ${id}: ${src.url}: ${e.message}`);
    if (state.sources[id]) next.sources[id] = state.sources[id];
    continue;
  }
  pages[id] = text;
  const r = region(text, src.watch);
  if (!r.ok) {
    changed++;
    console.log(`CHANGED      ${id}: page layout changed (${r.reason}); review the page and the watch markers. ${src.url}`);
    continue;
  }
  const hash = sha256(r.text);
  const eff = effectiveDate(text);
  const prev = state.sources[id];
  next.sources[id] = { url: src.url, sha256: hash, effective: eff, chars: r.text.length };
  const storeFile = join(store, `${id}.txt`);
  const reasons = [];
  if (!prev) reasons.push('no baseline yet');
  else {
    if (prev.sha256 !== hash) reasons.push('text changed');
    if ((prev.effective ?? null) !== (eff ?? null)) reasons.push(`effective date ${prev.effective} -> ${eff}`);
  }
  if (prev && reasons.length) {
    changed++;
    console.log(`CHANGED      ${id}: ${reasons.join('; ')}. ${src.url}`);
    if (existsSync(storeFile)) {
      const d = sentenceDiff(readFileSync(storeFile, 'utf8'), r.text);
      console.log(`             ${d.removedCount} sentence(s) removed, ${d.addedCount} added (showing up to 40 each):`);
      for (const x of d.removed) console.log(`             - ${x.slice(0, 300)}`);
      for (const x of d.added) console.log(`             + ${x.slice(0, 300)}`);
    } else {
      console.log('             (no stored copy from a previous run on this machine, so no sentence diff)');
    }
  } else if (!prev) {
    console.log(`BASELINE     ${id}: no stored hash; run with --update after review. ${src.url}`);
    changed++;
  } else {
    console.log(`unchanged    ${id}  (effective ${eff ?? 'n/a'})`);
  }
  writeFileSync(storeFile, r.text);
}

for (const [cid, c] of Object.entries(rules.clauses)) {
  const page = pages[c.source];
  if (page === undefined) continue;
  if (!page.includes(norm(c.quote))) { missing++; console.log(`QUOTE-MISSING ${cid}: no longer appears word for word on ${rules.sources[c.source].url}`); }
}
const total = Object.keys(rules.clauses).length;
console.log(`\nquotes: ${total - missing}/${total} still verbatim. pages changed: ${changed}. fetch errors: ${fetchErrors}. stored copies: ${store}`);

if (update) {
  if (fetchErrors || missing) {
    console.log('--update refused: fix fetch errors and missing quotes first.');
  } else {
    writeFileSync(STATE, JSON.stringify(next, null, 2) + '\n');
    rules.terms_last_checked = today;
    writeFileSync(RULES, JSON.stringify(rules, null, 2) + '\n');
    console.log(`updated rules/terms-state.json and terms_last_checked = ${today}`);
  }
}
process.exitCode = fetchErrors ? 3 : (changed || missing) ? 1 : 0;
