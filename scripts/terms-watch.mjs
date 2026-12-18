#!/usr/bin/env node
// terms-watch: fetch every Anthropic page the rules cite, then
//   1. check every quoted clause still appears word for word (a clause may list regional variants),
//   2. compare the watched part of each page (hash + effective date) with the known baselines in
//      rules/terms-state.json. Anthropic serves different versions by region (for example UK and US
//      Consumer Terms), so each page keeps one baseline per region; a match with any of them is "unchanged",
//   3. if a stored copy from a previous run on this machine exists, print the sentences added or removed,
//   4. for a quote that no longer matches, print the page text around where it used to be.
// Full page copies are kept OUTSIDE the repo (default ~/.cache/tos-guard/terms, or $TOS_GUARD_TERMS_STORE),
// because the repo links to the terms rather than copying them.
//
// Exit codes: 0 nothing changed; 1 something changed or a quote is missing (review the rules); 3 a page could not be fetched.
// Flags: --update --region NAME   record this machine's view as the baseline for region NAME (after a human
//                                 has reviewed the change and the rules) and set terms_last_checked.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { fetchText, region, effectiveDate, sha256, norm, sentenceDiff } from '../src/terms.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RULES = join(ROOT, 'rules', 'rules.json');
const STATE = join(ROOT, 'rules', 'terms-state.json');
const args = process.argv.slice(2);
const update = args.includes('--update');
const regionName = args.includes('--region') ? args[args.indexOf('--region') + 1] : null;
const store = process.env.TOS_GUARD_TERMS_STORE || join(homedir(), '.cache', 'tos-guard', 'terms');
const today = new Date().toISOString().slice(0, 10);
if (update && !regionName) { console.error('--update needs --region NAME (for example uk or us)'); process.exit(3); }

const rules = JSON.parse(readFileSync(RULES, 'utf8'));
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { sources: {} };
mkdirSync(store, { recursive: true });

let changed = 0;
let missing = 0;
let fetchErrors = 0;
const current = {};
const pages = {};

console.log(`terms-watch ${today}  (rules last checked against terms: ${rules.terms_last_checked})`);
for (const [id, src] of Object.entries(rules.sources)) {
  let text;
  try { text = await fetchText(src.url); } catch (e) {
    fetchErrors++;
    console.log(`FETCH-ERROR  ${id}: ${src.url}: ${e.message}`);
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
  current[id] = { sha256: hash, effective: eff, chars: r.text.length };
  const known = (state.sources[id] && state.sources[id].regions) || {};
  const match = Object.entries(known).find(([, v]) => v.sha256 === hash);
  const storeFile = join(store, `${id}.txt`);
  if (match) {
    console.log(`unchanged    ${id}  (matches the ${match[0]} baseline; effective ${eff ?? 'n/a'})`);
  } else {
    changed++;
    const effs = Object.entries(known).map(([k, v]) => `${k}: ${v.effective ?? 'n/a'}`).join(', ') || 'none';
    console.log(`CHANGED      ${id}: text matches no known baseline (${Object.keys(known).join(', ') || 'none recorded'}). Effective date now ${eff ?? 'n/a'}; baselines ${effs}. New hash ${hash} (${r.text.length} chars). ${src.url}`);
    if (existsSync(storeFile)) {
      const d = sentenceDiff(readFileSync(storeFile, 'utf8'), r.text);
      console.log(`             vs the copy stored by the last run here: ${d.removedCount} sentence(s) removed, ${d.addedCount} added (up to 40 each):`);
      for (const x of d.removed) console.log(`             - ${x.slice(0, 300)}`);
      for (const x of d.added) console.log(`             + ${x.slice(0, 300)}`);
    } else {
      console.log('             (no copy stored by a previous run on this machine, so no sentence diff)');
    }
  }
  writeFileSync(storeFile, r.text);
}

const words = (s) => norm(s).split(' ');
for (const [cid, c] of Object.entries(rules.clauses)) {
  const page = pages[c.source];
  if (page === undefined) continue;
  const variants = [{ region: c.region || 'primary', quote: c.quote }, ...(c.variants || [])];
  const hit = variants.find((v) => page.includes(norm(v.quote)));
  if (hit) continue;
  missing++;
  console.log(`QUOTE-MISSING ${cid}: no variant (${variants.map((v) => v.region).join(', ')}) appears word for word on ${rules.sources[c.source].url}`);
  const w = words(c.quote);
  const probes = [w.slice(0, 5).join(' '), w.slice(-5).join(' '), w.slice(Math.floor(w.length / 2), Math.floor(w.length / 2) + 4).join(' ')];
  const at = probes.map((p) => page.indexOf(p)).find((i) => i >= 0);
  if (at !== undefined) console.log(`             page text near the old wording: «${page.slice(Math.max(0, at - 150), at + 450)}»`);
  else console.log('             none of the old wording was found on the page');
}
const total = Object.keys(rules.clauses).length;
console.log(`\nquotes: ${total - missing}/${total} still verbatim. pages changed: ${changed}. fetch errors: ${fetchErrors}. stored copies: ${store}`);

if (update) {
  if (fetchErrors || missing) {
    console.log('--update refused: fix fetch errors and missing quotes first.');
  } else {
    const next = { checked_on: today, sources: {} };
    for (const [id, src] of Object.entries(rules.sources)) {
      const regions = { ...((state.sources[id] && state.sources[id].regions) || {}) };
      if (current[id]) regions[regionName] = current[id];
      next.sources[id] = { url: src.url, regions };
    }
    writeFileSync(STATE, JSON.stringify(next, null, 2) + '\n');
    rules.terms_last_checked = today;
    writeFileSync(RULES, JSON.stringify(rules, null, 2) + '\n');
    console.log(`updated the ${regionName} baselines in rules/terms-state.json and terms_last_checked = ${today}`);
  }
}
process.exitCode = fetchErrors ? 3 : (changed || missing) ? 1 : 0;
