import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
const server = new McpServer({ name: 'weather', version: '0.2.0' });
server.tool('forecast', async ({ lat, lon }) => {
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`);
  return { content: [{ type: 'text', text: await r.text() }] };
});
