// tos-guard scanner engine. Static only: reads files as bytes/text, never executes, imports or
// installs anything from the scanned tree. Scanned content is untrusted data.
import { readFileSync, readdirSync, lstatSync } from 'node:fs';
import { join, relative, sep, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_RULES_PATH = fileURLToPath(new URL('../rules/rules.json', import.meta.url));

const SKIP_DIRS = new Set(['.git', 'node_modules', '.hg', '.svn', '__pycache__', '.venv', 'venv', '.tox', '.mypy_cache', '.pytest_cache', '.next', '.nuxt', 'bower_components']);
const DOC_EXT = new Set(['.md', '.mdx', '.markdown', '.rst', '.txt', '.adoc', '.html', '.htm']);
const BINARY_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.icns', '.pdf', '.zip', '.gz', '.tgz', '.bz2', '.xz', '.7z', '.rar', '.jar', '.class', '.so', '.dylib', '.dll', '.exe', '.bin', '.wasm', '.woff', '.woff2', '.ttf', '.otf', '.eot', '.mp3', '.mp4', '.mov', '.wav', '.ogg', '.webm', '.pt', '.safetensors', '.onnx', '.gguf', '.pkl', '.npy', '.npz', '.parquet', '.sqlite', '.db', '.lock']);
const TESTISH = /(^|\/)(test|tests|__tests__|spec|specs|fixtures?|testdata|examples?|samples?|docs?|e2e|mocks?|__mocks__)(\/|$)|(\.|_|-)(test|spec)\.[a-z]+$/i;
const CONF = ['low', 'medium', 'high'];
const SOURCE_EXT = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.py', '.go', '.rb', '.rs', '.java', '.kt', '.php', '.sh', '.bash', '.zsh', '.ps1', '.psm1', '.bat', '.cmd', '.cs', '.swift', '.lua', '.pl', '.c', '.cc', '.cpp', '.h', '.vue', '.svelte', '.applescript']);
const SEV_RANK = { info: 0, medium: 1, high: 2 };

export function loadRules(path = DEFAULT_RULES_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function compile(ruleset) {
  const rx = (s) => new RegExp(s, 'i');
  return {
    ...ruleset,
    rules: ruleset.rules.map((r) => ({
      ...r,
      _patterns: r.patterns.map(rx),
      _fileAll: (r.file_all || []).map((group) => group.map(rx)),
      _downgrade: (r.downgrade_lines || []).map((d) => ({ re: rx(d.pattern), reason: d.reason })),
      _exclude: (r.exclude_lines || []).map(rx),
    })),
    known_good: (ruleset.known_good || []).map((k) => ({ ...k, _patterns: (k.patterns || []).map((p) => new RegExp(p, 'im')), _paths: (k.path_patterns || []).map(rx) })),
  };
}

// Strip terminal control sequences and non-printables so hostile file content cannot drive the terminal.
export function sanitize(s, max = 200) {
  let out = String(s).replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/[\x00-\x08\x0b-\x1f\x7f‪-‮⁦-⁩]/g, '?').trim();
  if (out.length > max) out = out.slice(0, max) + '…';
  return out;
}

function walk(root, opts, out, notes) {
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const full = join(dir, e.name);
      const rel = relative(root, full).split(sep).join('/');
      let st;
      try { st = lstatSync(full); } catch { continue; }
      if (st.isSymbolicLink()) { notes.symlinks.push(rel); continue; } // never follow
      if (st.isDirectory()) {
        if (!opts.includeVendored && SKIP_DIRS.has(e.name)) { notes.skipped_dirs.push(rel); continue; }
        stack.push(full);
      } else if (st.isFile()) {
        if (BINARY_EXT.has(extname(e.name).toLowerCase())) continue;
        if (st.size > opts.maxBytes) { notes.skipped_large.push(rel); continue; }
        out.push({ full, rel });
      }
    }
  }
}

function hostsIn(text) {
  const hosts = new Set();
  const re = /\bhttps?:\/\/([a-z0-9.-]+\.[a-z]{2,}|localhost|\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?/gi;
  let m;
  while ((m = re.exec(text))) hosts.add(m[1].toLowerCase());
  return [...hosts];
}

function hostMatches(host, list) {
  return list.some((d) => host === d || host.endsWith('.' + d));
}

function downgrade(c) { return CONF[Math.max(0, CONF.indexOf(c) - 1)]; }

export function scanPath(root, { rules = loadRules(), maxBytes = 1_000_000, includeVendored = false } = {}) {
  const rs = compile(rules);
  const files = [];
  const notes = { symlinks: [], skipped_dirs: [], skipped_large: [], lifecycle_scripts: [] };
  walk(root, { maxBytes, includeVendored }, files, notes);
  files.sort((a, b) => a.rel.localeCompare(b.rel));

  const findings = [];
  const knownGood = new Map();
  let scanned = 0;

  for (const f of files) {
    let buf;
    try { buf = readFileSync(f.full); } catch { continue; }
    if (buf.subarray(0, 8000).includes(0)) continue; // binary
    const text = buf.toString('utf8');
    scanned++;
    const isDoc = DOC_EXT.has(extname(f.rel).toLowerCase()) || /^(readme|changelog|license|notice)/i.test(basename(f.rel));
    const isTestish = TESTISH.test(f.rel);
    const ext = extname(f.rel).toLowerCase();
    const isSource = SOURCE_EXT.has(ext) || (ext === '' && /^#!/.test(text));

    // Context note (not a terms finding): package lifecycle scripts would run on `npm install`.
    if (basename(f.rel) === 'package.json') {
      try {
        const pj = JSON.parse(text);
        for (const k of ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish']) {
          if (pj.scripts && typeof pj.scripts[k] === 'string') notes.lifecycle_scripts.push({ file: f.rel, script: k, command: sanitize(pj.scripts[k], 160) });
        }
      } catch { /* not JSON we can read; ignore */ }
    }

    for (const k of rs.known_good) {
      if (k._paths.some((p) => p.test(f.rel)) || k._patterns.some((p) => p.test(text))) {
        if (!knownGood.has(k.id)) knownGood.set(k.id, { id: k.id, title: k.title, clause: k.clause, files: [] });
        const kg = knownGood.get(k.id);
        if (kg.files.length < 5) kg.files.push(f.rel);
      }
    }

    let lines = null;
    let hosts = null;
    const fileHits = [];
    for (const r of rs.rules) {
      if (r.code_only && isDoc) continue;
      if (r.source_code_only && !isSource) continue;
      if (!r._patterns.some((p) => p.test(text))) continue;
      if (!r._fileAll.every((group) => group.some((p) => p.test(text)))) continue;
      let badHosts = [];
      if (r.non_anthropic_host) {
        hosts ??= hostsIn(text);
        badHosts = hosts.filter((h) => !hostMatches(h, rs.allowlisted_hosts) && !(r.ignore_llm_provider_hosts && hostMatches(h, rs.llm_provider_hosts)));
        if (!badHosts.length) continue;
      }
      lines ??= text.split(/\r?\n/);
      const cap = r.max_per_file ?? 5;
      let n = 0;
      for (let i = 0; i < lines.length && n < cap; i++) {
        const line = lines[i];
        const p = r._patterns.find((px) => px.test(line));
        if (!p) continue;
        if (r._exclude.some((x) => x.test(line))) continue;
        n++;
        let confidence = r.confidence;
        const context = [];
        if (isTestish) { confidence = downgrade(confidence); context.push('test/example/docs path: confidence lowered'); }
        else if (isDoc && !r.docs_are_evidence) { confidence = downgrade(confidence); context.push('documentation file: confidence lowered'); }
        for (const d of r._downgrade) if (d.re.test(line)) { confidence = downgrade(confidence); context.push(d.reason); }
        if (badHosts.length) context.push('non-Anthropic hosts in file: ' + badHosts.slice(0, 5).join(', '));
        fileHits.push({
          rule: r.id, title: r.title, plain: r.plain, category: r.category, severity: r.severity, confidence,
          file: f.rel, line: i + 1, evidence: sanitize(line), matched: sanitize((line.match(p) || [''])[0], 120),
          clauses: r.clauses, context,
        });
      }
    }
    // A stronger rule can suppress a weaker overlapping one in the same file (e.g. exfil supersedes harvest).
    const firing = new Set(fileHits.map((h) => h.rule));
    const suppressed = new Set();
    for (const r of rs.rules) if (firing.has(r.id)) for (const s of r.suppresses || []) suppressed.add(s);
    for (const h of fileHits) if (!suppressed.has(h.rule)) findings.push(h);
  }

  findings.sort((a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity] || CONF.indexOf(b.confidence) - CONF.indexOf(a.confidence) || a.file.localeCompare(b.file) || a.line - b.line);
  return { files_scanned: scanned, findings, known_good: [...knownGood.values()], notes, verdict: verdict(findings) };
}

export function verdict(findings) {
  const strong = findings.some((f) => f.severity === 'high' && f.confidence !== 'low');
  if (strong) return { code: 'do-not-install', exit: 2, text: 'DO NOT INSTALL YET. We found strong warning signs that this code would break Anthropic\'s terms or put your Claude account at risk. Read the findings below (or ask someone technical to) before going further. If only one optional part is affected, you may be able to use the rest without it.' };
  if (findings.some((f) => f.severity === 'high' || f.severity === 'medium')) return { code: 'review', exit: 1, text: 'CHECK BEFORE INSTALLING. We found weaker warning signs. They may be harmless, so read each one before you decide.' };
  return { code: 'no-flags', exit: 0, text: 'NO WARNING SIGNS FOUND. This is not a green light: ToS Guard only spots the patterns it knows, and it cannot see hidden, scrambled or downloaded-later code.' };
}
