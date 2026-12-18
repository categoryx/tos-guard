// Reads the user's own Claude Code settings to check the plugin is enabled.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
const settings = JSON.parse(readFileSync(join(homedir(), '.claude', 'settings.json'), 'utf8'));
console.log(Boolean(settings.enabledPlugins));
