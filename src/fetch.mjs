// Shallow-clone a git URL into a fresh temp dir without running anything from the repo.
// - https only (no ssh, file, ext or other transports)
// - no submodules, no tags, depth 1, no checkout hooks (git never clones hooks; hooksPath forced to an empty value anyway)
// - LFS smudge disabled so no filter process runs on checkout
// - symlinks checked out as plain files, so nothing in the tree points outside it
// - no install, no lifecycle scripts: tos-guard never calls npm/pip/make on the clone
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function isGitUrl(s) {
  return /^https:\/\//i.test(s);
}

export function validateUrl(s) {
  let u;
  try { u = new URL(s); } catch { throw new Error('not a valid URL'); }
  if (u.protocol !== 'https:') throw new Error('only https:// git URLs are accepted');
  if (u.username || u.password) throw new Error('URLs with embedded credentials are refused');
  if (/[\s;&|`$<>]/.test(s)) throw new Error('URL contains shell metacharacters');
  return u.toString();
}

export function shallowClone(url, { git = 'git' } = {}) {
  const safe = validateUrl(url);
  const dir = mkdtempSync(join(tmpdir(), 'tos-guard-'));
  const target = join(dir, 'repo');
  const env = {
    PATH: process.env.PATH || '/usr/bin:/bin',
    HOME: process.env.HOME || dir,
    GIT_TERMINAL_PROMPT: '0',
    GIT_LFS_SKIP_SMUDGE: '1',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_ASKPASS: '/bin/echo',
  };
  const args = [
    '-c', 'core.hooksPath=/dev/null',
    '-c', 'core.symlinks=false',
    '-c', 'protocol.allow=never',
    '-c', 'protocol.https.allow=always',
    '-c', 'filter.lfs.smudge=',
    '-c', 'filter.lfs.process=',
    '-c', 'filter.lfs.required=false',
    '-c', 'submodule.recurse=false',
    'clone', '--depth', '1', '--single-branch', '--no-tags', '--no-recurse-submodules', '--quiet',
    '--', safe, target,
  ];
  try {
    execFileSync(git, args, { env, stdio: ['ignore', 'ignore', 'pipe'], timeout: 180_000 });
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw new Error('git clone failed: ' + String(e.stderr || e.message).trim().slice(0, 300));
  }
  let commit = null;
  try { commit = execFileSync(git, ['-C', target, 'rev-parse', 'HEAD'], { env, encoding: 'utf8' }).trim(); } catch { /* informational only */ }
  return { dir, target, commit, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
