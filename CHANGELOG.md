# Changelog

## 1.0.0 (2026-12-18)

First release.

- Static scanner CLI (`bin/tos-guard`, `bin/tos-guard.mjs`) for local paths and https git URLs. Hardened shallow clone. Text and JSON output. Exit codes 0, 1, 2 and 3.
- 18 rules in `rules/rules.json`, mapped to 22 verbatim clauses from the Consumer Terms (effective 2025-10-08, UK version), Commercial Terms (2025-06-17), Usage Policy (2026-12-08), the Claude Code legal and compliance page and the Agent SDK overview, all read 2026-12-18.
- Known-good signals: official SDK with your own key, Agent SDK, Claude Code plugins and skills, MCP servers, `anthropics/claude-code-action`.
- Claude Code skill (`SKILL.md`).
- Tests: a positive fixture per rule, four negative controls, a per-rule mutation check, symlink, lifecycle-script, sanitiser, URL-validation, CLI and wrapper tests.
- Every rule records the Anthropic pages, effective dates and read dates it was written against (`written_against`). `terms_last_checked` is shown in every scan, with a warning after 60 days.
- `scripts/terms-watch.mjs` and a weekly GitHub Action re-check every quote, hash the cited part of each page, compare effective dates and show added or removed sentences. The repo holds hashes only, and comparison copies live outside it.
- Plain-English explanation on every finding, and a prominent disclaimer in the README and in every scan output.
- Tuned after sanity runs on three public repos. The tuning removed false positives from credential-rotation advice, "avoid rate limits" advice, ChatGPT Plus/Pro wording, Gemini's `JAILBREAK` safety enum, "fact-extraction system prompt", Helm "auto-registration" and docker-compose credential mounts, which are now reported at low confidence.
- Region-aware terms watch: each page keeps a baseline per region (UK and US recorded), and clauses can carry regional quote variants. The first CI run on a US runner found that the US Consumer Terms split the account-sharing clause into two sentences. That wording is now recorded as the `us` variant.
