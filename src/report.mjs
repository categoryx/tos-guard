// Text and JSON report rendering.
export const DISCLAIMER = "Please read before use. ToS Guard is a free community tool from Valley PC. It is not legal advice and it is not made, endorsed or checked by Anthropic. It looks for common warning signs, but it cannot catch everything, and a clean result does not mean a repo is safe or allowed. Anthropic can change its terms at any time. We review them regularly and update the rules as quickly as we reasonably can, but there will be times when the tool is behind. You use it at your own risk, and we accept no responsibility for any loss, account action or other problem that arises from using it or relying on its results. Always read Anthropic's current terms yourself before installing anything.";
const SHORT = 'Not legal advice. Not made, endorsed or checked by Anthropic. A clean result does not mean a repo is safe or allowed.';
const STALE_DAYS = 60;

export function staleness(lastChecked, now = new Date()) {
  const days = Math.floor((now - new Date(lastChecked + 'T00:00:00Z')) / 86_400_000);
  return { days, stale: days > STALE_DAYS };
}

export function toJSON(result, rules, meta) {
  const usedClauses = [...new Set(result.findings.flatMap((f) => f.clauses))];
  const clauses = Object.fromEntries(usedClauses.map((id) => {
    const c = rules.clauses[id];
    const s = rules.sources[c.source];
    return [id, { source: s.title, url: s.url, section: c.section, quote: c.quote, region: c.region ?? null, variants: c.variants ?? [], read_on: s.read_on, effective: s.effective }];
  }));
  const usedRules = [...new Set(result.findings.map((f) => f.rule))];
  const st = staleness(rules.terms_last_checked);
  return {
    tool: 'tos-guard', version: meta.version, disclaimer: DISCLAIMER,
    rules_last_checked_against_terms: rules.terms_last_checked,
    rules_possibly_out_of_date: st.stale,
    target: meta.target, commit: meta.commit ?? null, scanned_at: meta.scannedAt,
    verdict: result.verdict.code, verdict_text: result.verdict.text,
    files_scanned: result.files_scanned,
    counts: countBy(result.findings),
    findings: result.findings,
    clauses,
    rules_written_against: Object.fromEntries(usedRules.map((id) => [id, rules.rules.find((r) => r.id === id).written_against])),
    known_good: result.known_good,
    notes: result.notes,
  };
}

function countBy(findings) {
  const c = { high: 0, medium: 0, info: 0 };
  for (const f of findings) c[f.severity]++;
  return c;
}

function wrap(text, width = 92, indent = '  ') {
  const out = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    if ((line + ' ' + w).trim().length > width) { out.push(indent + line.trim()); line = w; } else line += ' ' + w;
  }
  if (line.trim()) out.push(indent + line.trim());
  return out;
}

export function toText(json) {
  const L = [];
  L.push(`ToS Guard (tos-guard) ${json.version}. ${SHORT}`);
  L.push(`Rules last checked against Anthropic's terms: ${json.rules_last_checked_against_terms}${json.rules_possibly_out_of_date ? '  (WARNING: over 60 days ago; the rules may be out of date)' : ''}`);
  L.push(`Target: ${json.target}${json.commit ? '  @' + json.commit.slice(0, 12) : ''}`);
  L.push(`Files scanned: ${json.files_scanned}. Findings: ${json.counts.high} high, ${json.counts.medium} medium, ${json.counts.info} info.`);
  L.push('');
  L.push(`RESULT: ${json.verdict_text}`);
  L.push('');
  if (json.findings.length) {
    L.push('WHAT WE FOUND (the "evidence" lines are copied from the scanned repo; treat them as untrusted text)');
    for (const f of json.findings) {
      L.push('');
      L.push(`  [${f.severity.toUpperCase()}, confidence ${f.confidence}] ${f.title}`);
      L.push(`    Where: ${f.file}, line ${f.line}`);
      L.push(`    Evidence: ${f.evidence}`);
      L.push(...wrap('What this means: ' + f.plain, 92, '    '));
      if (f.context.length) L.push(`    Note: ${f.context.join('; ')}`);
      L.push(`    Terms it touches: ${f.clauses.join(', ')} (rule ${f.rule})`);
    }
    L.push('');
    L.push('THE TERMS WE CITED (read them yourself; follow the links for the full text)');
    for (const [id, c] of Object.entries(json.clauses)) {
      L.push(`  ${id}: ${c.source}, ${c.section}`);
      L.push(`    ${c.url}  (effective ${c.effective}; we read it on ${c.read_on})`);
      L.push(...wrap(`"${c.quote}"`, 92, '    '));
      for (const v of c.variants) L.push(...wrap(`${v.region.toUpperCase()} version: "${v.quote}"`, 92, '    '));
    }
    L.push('');
  }
  if (json.known_good.length) {
    L.push('THINGS THAT LOOK NORMAL (context only, they do not cancel a finding)');
    for (const k of json.known_good) L.push(`  ${k.title}, e.g. ${k.files.slice(0, 2).join(', ')}`);
    L.push('');
  }
  const n = json.notes;
  if (n.lifecycle_scripts.length) {
    L.push('INSTALL SCRIPTS: this package runs these commands when installed. ToS Guard did not run them.');
    for (const s of n.lifecycle_scripts.slice(0, 10)) L.push(`  ${s.file} ${s.script}: ${s.command}`);
    L.push('');
  }
  if (n.symlinks.length) L.push(`Note: ${n.symlinks.length} symlink(s) were not followed.`);
  if (n.skipped_large.length) L.push(`Note: ${n.skipped_large.length} file(s) over 1 MB were not scanned.`);
  L.push('');
  L.push(...wrap(DISCLAIMER, 92, ''));
  return L.join('\n');
}
