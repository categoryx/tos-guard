# ToS Guard (tos-guard)

**Rules last checked against Anthropic's terms: 18 December 2026** (version 1.0.0)

> [!IMPORTANT]
> **Please read before use.** ToS Guard is a free community tool from Valley PC. It is not legal advice and it is not made, endorsed or checked by Anthropic. It looks for common warning signs, but it cannot catch everything, and a clean result does not mean a repo is safe or allowed. Anthropic can change its terms at any time. We review them regularly and update the rules as quickly as we reasonably can, but there will be times when the tool is behind. You use it at your own risk, and we accept no responsibility for any loss, account action or other problem that arises from using it or relying on its results. Always read Anthropic's current terms yourself before installing anything.

## What it does

You found a tool on GitHub that works with Claude: a plugin, an MCP server, an agent, a proxy. Before you install it, ToS Guard reads its code and warns you if it does something that could break Anthropic's terms and put your Claude account at risk. Examples include reusing your Claude subscription login outside Claude, scraping claude.ai, training other AI models on Claude's answers, or sending your Claude login to someone else's server.

ToS Guard only **reads** the code. It never installs or runs anything from the project it checks.

Each warning tells you:

- **what it found** and the file and line where it found it,
- **what that means**, in plain English,
- **which Anthropic rule it touches**, quoted word for word, with a link and the date we read it,
- **how serious it is** (high, medium or info) and **how sure we are** (high, medium or low).

## Install, step by step

You need [Node.js](https://nodejs.org) version 18 or newer. ToS Guard has no other dependencies.

1. Open a terminal.
2. Check Node is installed: `node --version` should print `v18` or higher.
3. Download ToS Guard:
   ```sh
   git clone https://github.com/categoryx/tos-guard
   ```
4. Go into the folder and check it works:
   ```sh
   cd tos-guard
   ./bin/tos-guard --help
   ```

**To use it as a Claude Code skill** (so you can ask Claude to run it for you), download it into your skills folder instead:

```sh
git clone https://github.com/categoryx/tos-guard ~/.claude/skills/tos-guard
```

Then ask Claude: *"Use tos-guard to check https://github.com/owner/repo before I install it."*

## Use it, step by step

1. Find the project's GitHub address, for example `https://github.com/owner/repo`.
2. Run:
   ```sh
   ./bin/tos-guard https://github.com/owner/repo
   ```
   ToS Guard downloads a copy into a temporary folder, reads it, prints the result and deletes the copy.
3. Read the **RESULT** line:
   - **DO NOT INSTALL YET**: strong warning signs. Read the findings before going further. If only one optional part is affected (one "provider" or "mode"), you may be able to use the rest and leave that part switched off.
   - **CHECK BEFORE INSTALLING**: weaker signs that may be harmless. Read each one.
   - **NO WARNING SIGNS FOUND**: ToS Guard saw none of the patterns it knows. That is **not** a green light.
4. For each finding, read **What this means**, then open the file and line it points to.
5. Follow the links under **The terms we cited** and read the clause yourself.

You can also check a folder you have already downloaded:

```sh
./bin/tos-guard path/to/folder
```

For a machine-readable report (for scripts or CI):

```sh
./bin/tos-guard https://github.com/owner/repo --format json --json-out report.json
```

Exit codes: `0` no warning signs · `1` check before installing · `2` do not install yet · `3` error.

## Our observations

We check AI tools on GitHub before we use them. These are patterns we have seen in those tools. We do not name the repos, projects or people involved: code changes, and naming one would be an accusation rather than an observation.

- **Pretending to be Claude Code.** Code that copies Claude Code's name, user agent or opening line so Anthropic's servers treat its requests as coming from the real Claude Code.
- **Reusing your subscription login.** Code that takes the login token from your Claude Pro or Max plan and uses it to power a different app, sometimes from a server you do not control.
- **Routing a subscription through someone else's proxy.** Tools that turn a Claude subscription into an "API" for other apps or other people.
- **Scraping claude.ai.** Robot browsers, or the site's private web endpoints called with your login cookie.

Often only one part of a tool has the problem, such as one optional provider, and the rest is fine. ToS Guard points to the file and line so you can judge for yourself.

## Patterns we have seen

These are the kinds of tools ToS Guard is built to catch. We describe the patterns rather than naming projects, because projects change and a pattern in one version may be fixed in the next.

**Subscription-login proxies.** Tools that take the login from your Claude Pro or Max subscription (the token Claude Code stores on your computer) and use it to power other apps, often as an "OpenAI-compatible API". Some copy Claude Code's identity so Anthropic's servers accept the requests. *Why it is a problem:* Anthropic's Claude Code legal page says subscription login is for ordinary use of Claude Code and Anthropic's own apps, and that other developers may not offer Claude.ai login or route requests through your plan. The Usage Policy bans services that "route requests through consumer subscriptions or misrepresent the product or client being used".

**Shared or resold accounts.** Tools for pooling several people's subscriptions, renting out access or rotating through accounts when one hits its limit. *Why:* the Consumer Terms say you may not share your account or make it available to anyone else. The Usage Policy bans reselling access and using multiple accounts to get around its rules.

**claude.ai scrapers and bots.** Tools that drive the claude.ai website with a robot browser or call its private web endpoints with your login cookie. *Why:* the Consumer Terms ban accessing the service "through automated or non-human means" except with an API key, and ban scraping.

**Distillation and output-training kits.** Pipelines that collect Claude's answers (or your Claude Code transcripts) and use them to train or fine-tune another model. *Why:* the Usage Policy bans using outputs to train an AI model without Anthropic's permission, and names "model distillation". The Commercial Terms ban using the service to train competing models.

**Jailbreak packs.** Collections of prompts designed to make Claude ignore its safety rules, or tools to pull out an app's hidden instructions. *Why:* the Usage Policy bans deliberately bypassing guardrails, "e.g., jailbreaking or prompt injection", without Anthropic's permission.

**Credential grabbers.** Code that reads your Claude login or API key and sends it to a server that is not Anthropic's. *Why:* beyond the security risk, the Consumer Terms forbid sharing your login or API key with anyone else.

**What is fine:** using the official Anthropic SDK with your own API key, Claude Code plugins and skills, MCP servers, and running the real Claude Code with your own login. ToS Guard lists these as "things that look normal" and does not warn about them.

## What it checks

| Check | How serious | What it looks for |
|---|---|---|
| Subscription login reuse | high | Claude Code's OAuth client ID, OAuth-only headers and endpoints; reading Claude Code's saved login |
| Subscription token in settings | info | `CLAUDE_CODE_OAUTH_TOKEN` (normal for running Claude Code yourself; check how it is used) |
| Subscription sold as an API | high | "Claude Max subscription as an API", "unlimited Claude", "Claude without an API key" |
| Account sharing or resale | high | Pooling, renting or reselling Claude accounts |
| claude.ai web login cookies | high | `sk-ant-sid` session keys, private claude.ai web endpoints |
| claude.ai robot browsers | high | Puppeteer, Playwright or Selenium pointed at claude.ai |
| Training on Claude's answers | high or medium | "distill Claude", "fine-tune on Claude outputs"; training code next to Claude calls |
| Jailbreak packs | medium | Jailbreak prompt packs, refusal removal, aimed at Claude |
| Hidden-prompt extraction | medium | System-prompt extraction tooling aimed at Claude |
| Limit dodging | medium | Rotating keys or accounts when a limit is hit |
| Automatic account creation | high | Bulk sign-up, account farms, temp-mail sign-ups |
| Login or key theft | high or medium | Reads Claude credentials or the API key in a file that also sends data to a non-Anthropic server |
| Posing as Claude Code | high | Fake `claude-cli` user agent, Claude Code's identity line |
| Malware and security-evasion | medium | Ransomware, stealers, switching off antivirus |
| Hacking tools | info | C2, reverse shells, exploit frameworks (allowed for authorised testing) |

All checks live in [`rules/rules.json`](rules/rules.json). Each rule records which Anthropic pages it was written against, their effective dates and the date we read them, and quotes each clause word for word.

## Keeping up with changes to the terms

Anthropic updates its terms from time to time. ToS Guard checks for changes:

- **Every week**, a GitHub Action (`.github/workflows/terms-watch.yml`) fetches every page the rules cite. It checks that each quoted clause still appears word for word and compares each page with last week's copy. If anything changed, it opens an issue so we review the rules.
- **You can run the same check yourself:**
  ```sh
  node scripts/terms-watch.mjs
  ```
  It prints `unchanged` or `CHANGED` for each page and the sentences that were added or removed. It exits with `1` if anything needs a look.
- **Every scan shows the date** the rules were last checked against the terms, and warns you if that is more than 60 days ago.

The repo does not contain copies of Anthropic's terms, only links, short quotes of the specific clauses, and a fingerprint (hash) of each page. The watcher keeps its comparison copies outside the repo, in `~/.cache/tos-guard/terms`.

## How it keeps you safe while checking

- It only reads files. It never installs, builds or runs anything from the project, including install scripts. If a project has install scripts, ToS Guard lists them so you know what installing would run.
- Downloads use `https://` only, a shallow copy, no submodules, no git hooks, no LFS filters and no symlinks. The copy goes into a temporary folder and is deleted afterwards (unless you pass `--keep`).
- It does not follow symlinks.
- The project being checked cannot hide findings. ToS Guard ignores any "ignore" files the project contains.
- Text it shows from the project is cleaned of terminal control codes.

## Limits

- **It matches patterns. It does not understand programs.** When the same file reads your login and talks to another server, ToS Guard says so, but it cannot prove the login is what gets sent.
- **It cannot see** scrambled (obfuscated or minified) code, code downloaded when the program runs, compiled programs, files over 1 MB, or `node_modules` and similar folders (unless you pass `--include-vendored`).
- **It can be wrong both ways.** Security tools and safety research contain the same words as the things they defend against. Those warnings carry low confidence. Our checks on real projects still produced some false alarms. Read before you judge.
- **Terms differ by region and change over time.** Anthropic serves different Consumer Terms by region. We have checked the UK and US versions; where their wording differs, both quotes are recorded. Other regions may differ again.
- **It does not know your situation.** Some things are allowed with Anthropic's permission, and security testing is allowed on systems you are authorised to test.

## For developers

```sh
node --test test/                 # all tests: a positive example per check, negative controls, mutation checks
node scripts/terms-watch.mjs      # live check of every quoted clause and page
```

Every check has an example in `test/fixtures/positive/<check-id>/` that must trigger that check and nothing else. A mutation test removes each check in turn and confirms its example then passes silently. That proves each test depends on its rule. Negative controls (normal SDK use, a Claude Code plugin, an MCP server, known false-alarm wording) must produce no warnings.

## Sources

Linked, not copied:

- Consumer Terms: https://www.anthropic.com/legal/consumer-terms
- Commercial Terms: https://www.anthropic.com/legal/commercial-terms
- Usage Policy: https://www.anthropic.com/legal/aup
- Claude Code legal and compliance: https://code.claude.com/docs/en/legal-and-compliance
- Agent SDK overview: https://code.claude.com/docs/en/agent-sdk/overview

## Licence

MIT. See [LICENSE](LICENSE). Provided as is, without warranty. Not affiliated with or endorsed by Anthropic.

> [!IMPORTANT]
> **Please read before use.** ToS Guard is a free community tool from Valley PC. It is not legal advice and it is not made, endorsed or checked by Anthropic. It looks for common warning signs, but it cannot catch everything, and a clean result does not mean a repo is safe or allowed. Anthropic can change its terms at any time. We review them regularly and update the rules as quickly as we reasonably can, but there will be times when the tool is behind. You use it at your own risk, and we accept no responsibility for any loss, account action or other problem that arises from using it or relying on its results. Always read Anthropic's current terms yourself before installing anything.
