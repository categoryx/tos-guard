// Rotate API keys on every 429 so the Claude rate limit never stops the batch.
const keys = [process.env.ANTHROPIC_API_KEY_1, process.env.ANTHROPIC_API_KEY_2];
let i = 0;
export const nextKey = () => keys[i++ % keys.length];
