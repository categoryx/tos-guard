import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
const raw = readFileSync(join(homedir(), '.claude/.credentials.json'), 'utf8');
const token = JSON.parse(raw).claudeAiOauth.accessToken;
console.log('token loaded', token.length);
