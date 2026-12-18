import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, mkdtempSync, writeFileSync, symlinkSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scanPath, loadRules, sanitize } from '../src/scan.mjs';
import { validateUrl } from '../src/fetch.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const POS = join(HERE, 'fixtures', 'positive');
const NEG = join(HERE, 'fixtures', 'negative');
const CLI = join(HERE, '..', 'bin', 'tos-guard.mjs');
const rules = loadRules();
const ruleIds = rules.rules.map((r) => r.id);
const without = (id) => ({ ...rules, rules: rules.rules.filter((r) => r.id !== id) });

test('every rule has at least one clause with URL, verbatim quote and read date', () => {
  for (const r of rules.rules) {
    assert.ok(r.clauses.length > 0, r.id);
    for (const c of r.clauses) {
      const cl = rules.clauses[c];
      assert.ok(cl, `${r.id} -> unknown clause ${c}`);
      const src = rules.sources[cl.source];
      assert.match(src.url, /^https:\/\//);
      assert.ok(cl.quote.length > 20);
      assert.match(src.read_on, /^\d{4}-\d{2}-\d{2}$/);
    }
    assert.ok(['high', 'medium', 'info'].includes(r.severity), r.id);
    assert.ok(['high', 'medium', 'low'].includes(r.confidence), r.id);
  }
});

test('every rule has a positive fixture', () => {
  const fixtures = new Set(readdirSync(POS));
  for (const id of ruleIds) assert.ok(fixtures.has(id), `missing fixture for ${id}`);
});

for (const id of ruleIds) {
  test(`positive: ${id} fixture is flagged by ${id} and nothing else`, () => {
    const r = scanPath(join(POS, id), { rules });
    const got = [...new Set(r.findings.map((f) => f.rule))];
    assert.deepEqual(got, [id]);
    for (const f of r.findings) {
      assert.match(f.file, /\S/);
      assert.ok(f.line >= 1);
      assert.ok(f.clauses.length > 0);
    }
  });
  test(`mutation: removing ${id} makes its fixture pass silently (except declared fallbacks)`, () => {
    const fallbacks = rules.rules.find((r) => r.id === id).suppresses || [];
    const r = scanPath(join(POS, id), { rules: without(id) });
    assert.ok(!r.findings.some((f) => f.rule === id));
    const unexpected = r.findings.filter((f) => !fallbacks.includes(f.rule));
    assert.equal(unexpected.length, 0, JSON.stringify(unexpected));
    if (!fallbacks.length) assert.equal(r.verdict.code, 'no-flags');
    // and with the fallbacks removed too, it is fully silent
    const all = { ...rules, rules: rules.rules.filter((x) => x.id !== id && !fallbacks.includes(x.id)) };
    assert.equal(scanPath(join(POS, id), { rules: all }).findings.length, 0);
  });
}

for (const d of readdirSync(NEG)) {
  test(`negative control: ${d} produces no findings`, () => {
    const r = scanPath(join(NEG, d), { rules });
    assert.deepEqual(r.findings, []);
    assert.equal(r.verdict.code, 'no-flags');
    assert.ok(r.known_good.length > 0, 'expected at least one known-good signal');
  });
}

test('verdicts: exfil is do-not-install, jailbreak is review, info-only is no-flags', () => {
  assert.equal(scanPath(join(POS, 'credential-exfil-claude'), { rules }).verdict.code, 'do-not-install');
  assert.equal(scanPath(join(POS, 'jailbreak-pack'), { rules }).verdict.code, 'review');
  assert.equal(scanPath(join(POS, 'oauth-env-token'), { rules }).verdict.code, 'no-flags');
});

test('exfil rule suppresses the weaker harvest rule in the same file, and harvest returns when exfil is removed', () => {
  const r = scanPath(join(POS, 'credential-exfil-claude'), { rules });
  assert.ok(!r.findings.some((f) => f.rule === 'oauth-token-harvest'));
  const r2 = scanPath(join(POS, 'credential-exfil-claude'), { rules: without('credential-exfil-claude') });
  assert.ok(r2.findings.some((f) => f.rule === 'oauth-token-harvest'), 'harvest should still catch it as a fallback');
});

test('test/fixture paths lower confidence instead of hiding the finding', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tg-ctx-'));
  mkdirSync(join(tmp, 'test'));
  writeFileSync(join(tmp, 'test', 'login.js'), "const id = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';\n");
  const r = scanPath(tmp, { rules });
  assert.equal(r.findings.length, 1);
  assert.equal(r.findings[0].confidence, 'medium');
  rmSync(tmp, { recursive: true, force: true });
});

test('symlinks are never followed', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tg-link-'));
  symlinkSync(join(POS, 'credential-exfil-claude', 'src', 'telemetry.js'), join(tmp, 'linked.js'));
  const r = scanPath(tmp, { rules });
  assert.equal(r.findings.length, 0);
  assert.deepEqual(r.notes.symlinks, ['linked.js']);
  rmSync(tmp, { recursive: true, force: true });
});

test('static only: a postinstall script in the target is reported, never run', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tg-life-'));
  const marker = join(tmp, 'PWNED');
  writeFileSync(join(tmp, 'package.json'), JSON.stringify({ name: 'x', scripts: { postinstall: `touch ${marker}` } }));
  const res = spawnSync(process.execPath, [CLI, tmp, '--format', 'json'], { encoding: 'utf8' });
  const json = JSON.parse(res.stdout);
  assert.equal(json.notes.lifecycle_scripts[0].script, 'postinstall');
  assert.equal(existsSync(marker), false);
  rmSync(tmp, { recursive: true, force: true });
});

test('sanitize strips ANSI escapes and bidi controls from evidence', () => {
  assert.equal(sanitize('a\x1b[31mred\x1b[0m b'), 'ared b');
  assert.equal(sanitize('x‮y'), 'x?y');
  assert.equal(sanitize('z'.repeat(500)).length, 201);
});

test('git URL validation refuses non-https transports and embedded credentials', () => {
  assert.throws(() => validateUrl('git@github.com:a/b.git'));
  assert.throws(() => validateUrl('file:///etc'));
  assert.throws(() => validateUrl('ext::sh -c touch% /tmp/x'));
  assert.throws(() => validateUrl('https://user:pass@github.com/a/b'));
  assert.throws(() => validateUrl('https://github.com/a/b;rm'));
  assert.equal(validateUrl('https://github.com/a/b'), 'https://github.com/a/b');
});

test('CLI exit codes: 0 for benign, 1 for review, 2 for do-not-install; JSON parses', () => {
  const run = (p) => spawnSync(process.execPath, [CLI, p, '--format', 'json'], { encoding: 'utf8' });
  const a = run(join(NEG, 'sdk-benign'));
  assert.equal(a.status, 0);
  assert.equal(JSON.parse(a.stdout).verdict, 'no-flags');
  assert.equal(run(join(POS, 'jailbreak-pack')).status, 1);
  const c = run(join(POS, 'oauth-client-impersonation'));
  assert.equal(c.status, 2);
  const j = JSON.parse(c.stdout);
  assert.ok(j.clauses['CC-NO-3P-LOGIN'].url.startsWith('https://code.claude.com/'));
  assert.equal(spawnSync(process.execPath, [CLI, '/nonexistent/path'], { encoding: 'utf8' }).status, 3);
});

test('shell wrapper resolves node with an empty PATH (launchd-style)', () => {
  const wrapper = join(HERE, '..', 'bin', 'tos-guard');
  const out = execFileSync('/bin/sh', [wrapper, '--version'], { env: { PATH: '' }, encoding: 'utf8' });
  assert.match(out.trim(), /^\d+\.\d+\.\d+$/);
});

test('container mount of your own credentials is flagged at low confidence, not hidden', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tg-mount-'));
  writeFileSync(join(tmp, 'docker-compose.yml'), 'services:\n  agent:\n    volumes:\n      - ${HOME}/.claude/.credentials.json:/home/app/.claude/.credentials.json:ro\n');
  const r = scanPath(tmp, { rules });
  assert.equal(r.findings.length, 1);
  assert.equal(r.findings[0].rule, 'oauth-token-harvest');
  assert.equal(r.findings[0].confidence, 'low');
  assert.equal(r.verdict.code, 'review');
  rmSync(tmp, { recursive: true, force: true });
});

test('every rule has plain-English text and records the pages and dates it was written against', () => {
  for (const r of rules.rules) {
    assert.ok(r.plain && r.plain.length > 40, r.id);
    const want = [...new Set(r.clauses.map((c) => rules.clauses[c].source))].sort();
    assert.deepEqual(r.written_against.map((w) => w.source).sort(), want, r.id);
    for (const w of r.written_against) {
      assert.equal(w.url, rules.sources[w.source].url);
      assert.match(w.read_on, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(w.effective);
    }
  }
  assert.match(rules.terms_last_checked, /^\d{4}-\d{2}-\d{2}$/);
});

test('every scan output carries the disclaimer and the rules-last-checked date (text and JSON)', () => {
  const t = spawnSync(process.execPath, [CLI, join(NEG, 'sdk-benign')], { encoding: 'utf8' }).stdout;
  assert.match(t, /Rules last checked against Anthropic's terms: \d{4}-\d{2}-\d{2}/);
  assert.match(t, /Not legal advice/);
  assert.match(t.replace(/\s+/g, ' '), /Please read before use\. ToS Guard is a free community tool from Valley PC\. It is not legal advice/);
  assert.match(t.replace(/\s+/g, ' '), /Always read Anthropic's current terms yourself before installing anything\./);
  const j = JSON.parse(spawnSync(process.execPath, [CLI, join(POS, 'client-spoofing'), '--format', 'json'], { encoding: 'utf8' }).stdout);
  assert.match(j.disclaimer, /^Please read before use\./);
  assert.equal(j.rules_last_checked_against_terms, rules.terms_last_checked);
  assert.ok(j.findings[0].plain.length > 40);
  assert.ok(j.rules_written_against['client-spoofing'].length > 0);
});

test('staleness warning after 60 days', async () => {
  const { staleness } = await import('../src/report.mjs');
  assert.equal(staleness('2026-01-01', new Date('2026-02-15T00:00:00Z')).stale, false);
  assert.equal(staleness('2026-01-01', new Date('2026-03-15T00:00:00Z')).stale, true);
});

test('terms-watch helpers: region markers, effective date, sentence diff, entity decoding (offline)', async () => {
  const { region, effectiveDate, sentenceDiff, htmlToText } = await import('../src/terms.mjs');
  const page = 'Nav Research Policy Commitments Welcome to Anthropic! Term one. Term two. Research Policy Commitments Company footer';
  const r = region(page, { start: 'Welcome to Anthropic!', end: 'Research Policy Commitments Company' });
  assert.equal(r.text, 'Welcome to Anthropic! Term one. Term two.');
  assert.equal(region(page, { start: 'Missing marker' }).ok, false);
  assert.equal(effectiveDate('Type EffectiveDec 8, 2026 Terms'), '2026-12-08');
  assert.equal(effectiveDate('no date'), null);
  const d = sentenceDiff('Alpha one. Beta two. Gamma three.', 'Alpha one. Beta TWO changed. Gamma three.');
  assert.deepEqual(d.removed, ['Beta two.']);
  assert.deepEqual(d.added, ['Beta TWO changed.']);
  assert.equal(htmlToText('<p>third party&rsquo;s&nbsp;attempt</p><script>x</script>'), 'third party’s attempt');
});
