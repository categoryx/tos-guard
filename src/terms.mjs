// Fetch and normalise Anthropic terms pages for clause verification and change detection.
import { createHash } from 'node:crypto';

const ENTITIES = { '&amp;': '&', '&quot;': '"', '&#x27;': "'", '&#39;': "'", '&nbsp;': ' ', '&lt;': '<', '&gt;': '>', '&rsquo;': '’', '&lsquo;': '‘', '&ldquo;': '“', '&rdquo;': '”', '&mdash;': '—', '&ndash;': '–' };

export const norm = (s) => s.replace(/\s+/g, ' ').trim();

export function htmlToText(html) {
  return norm(
    html.replace(/<(script|style|svg|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&[a-z#0-9]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? (/^&#(\d+);$/.test(e) ? String.fromCodePoint(+e.slice(2, -1)) : e)),
  );
}

// The part of the page we watch: from the start marker to the end marker (both searched after the start).
export function region(text, watch) {
  if (!watch) return { ok: true, text };
  const s = text.indexOf(watch.start);
  if (s < 0) return { ok: false, reason: 'start marker not found' };
  const e = watch.end ? text.indexOf(watch.end, s + watch.start.length) : -1;
  if (watch.end && e < 0) return { ok: false, reason: 'end marker not found' };
  return { ok: true, text: text.slice(s, e < 0 ? undefined : e).trim() };
}

export function effectiveDate(text) {
  const m = text.match(/Effective\s*([A-Z][a-z]{2,8} \d{1,2}, \d{4})/);
  if (!m) return null;
  const d = new Date(m[1] + ' UTC');
  return Number.isNaN(d.getTime()) ? m[1] : d.toISOString().slice(0, 10);
}

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export async function fetchText(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; tos-guard-terms-watch/1.0)', accept: 'text/html' }, redirect: 'follow' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return htmlToText(await res.text());
}

// Sentence-level diff, good enough to show a reviewer what moved.
export function sentenceDiff(oldText, newText, max = 40) {
  const split = (t) => t.split(/(?<=[.;:])\s+(?=[A-Z0-9“"(])/).map((x) => x.trim()).filter(Boolean);
  const a = new Set(split(oldText));
  const b = new Set(split(newText));
  const removed = [...a].filter((x) => !b.has(x));
  const added = [...b].filter((x) => !a.has(x));
  return { removed: removed.slice(0, max), added: added.slice(0, max), removedCount: removed.length, addedCount: added.length };
}
