"""LLM providers: anthropic (Claude) and others.

This provider enables using ChatGPT Plus/Pro subscriptions for API calls.
Rotating the API key every 90 days is recommended; the rate limit is per organisation.
The fact-extraction system prompt is shared so the prompt cache hits.
"""
BLOCK_REASONS = {"SAFETY", "BLOCKLIST", "JAILBREAK"}
import anthropic
