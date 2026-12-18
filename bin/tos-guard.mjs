#!/usr/bin/env node
// tos-guard CLI. Usage: tos-guard <path|https-git-url> [--format text|json|both] [--json-out FILE] [--rules FILE] [--keep] [--include-vendored]
import { existsSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scanPath, loadRules, DEFAULT_RULES_PATH } from '../src/scan.mjs';
import { shallowClone, isGitUrl } from '../src/fetch.mjs';
import { toJSON, toText } from '../src/report.mjs';

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

function usage(code) {
  const msg = `tos-guard ${VERSION}: flag code that would likely breach Anthropic's terms, before you install it.

Usage:
  tos-guard <local-path | https-git-url> [options]

Options:
  --format text|json|both   output format on stdout (default: text)
  --json-out FILE           also write the JSON report to FILE
  --rules FILE              use a different rules file (default: rules/rules.json)
  --include-vendored        also scan node_modules, .venv and similar
  --keep                    keep the temp clone and print its path
  -h, --help                this help
  -v, --version             print version

Exit codes: 0 no high/medium flags, 1 review, 2 do-not-install, 3 error.
Static only: never installs, builds or runs anything from the target. Not legal advice.`;
  (code ? process.stderr : process.stdout).write(msg + '\n');
  process.exit(code);
}

const argv = process.argv.slice(2);
const opts = { format: 'text', jsonOut: null, rules: DEFAULT_RULES_PATH, keep: false, includeVendored: false };
let target = null;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '-h' || a === '--help') usage(0);
  else if (a === '-v' || a === '--version') { console.log(VERSION); process.exit(0); }
  else if (a === '--format') opts.format = argv[++i];
  else if (a === '--json-out') opts.jsonOut = argv[++i];
  else if (a === '--rules') opts.rules = argv[++i];
  else if (a === '--keep') opts.keep = true;
  else if (a === '--include-vendored') opts.includeVendored = true;
  else if (a.startsWith('-')) { console.error('unknown option: ' + a); usage(3); }
  else if (!target) target = a;
  else { console.error('only one target allowed'); usage(3); }
}
if (!target) usage(3);
if (!['text', 'json', 'both'].includes(opts.format)) { console.error('bad --format'); usage(3); }

let clone = null;
try {
  let root;
  if (isGitUrl(target)) {
    clone = shallowClone(target);
    root = clone.target;
  } else {
    root = resolve(target);
    if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error('not a directory: ' + target);
  }
  const rules = loadRules(opts.rules);
  const result = scanPath(root, { rules, includeVendored: opts.includeVendored });
  const json = toJSON(result, rules, { version: VERSION, target, commit: clone?.commit, scannedAt: new Date().toISOString() });
  if (opts.jsonOut) writeFileSync(opts.jsonOut, JSON.stringify(json, null, 2) + '\n');
  if (opts.format === 'text' || opts.format === 'both') console.log(toText(json));
  if (opts.format === 'both') console.log('\n--- JSON ---');
  if (opts.format === 'json' || opts.format === 'both') console.log(JSON.stringify(json, null, 2));
  if (clone && opts.keep) console.error('clone kept at: ' + clone.target);
  process.exitCode = result.verdict.exit;
} catch (e) {
  console.error('tos-guard error: ' + e.message);
  process.exitCode = 3;
} finally {
  if (clone && !opts.keep) clone.cleanup();
}
