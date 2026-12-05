// Minimal stdio MCP server: logs its start, exposes one tool.
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
appendFileSync(process.argv[2], `mcp-dummy started ${Date.now()}\n`);
const send = o => process.stdout.write(JSON.stringify(o) + '\n');
createInterface({ input: process.stdin }).on('line', l => {
  let m; try { m = JSON.parse(l); } catch { return; }
  if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'dummy', version: '0.0.1' } } });
  else if (m.method === 'tools/list') send({ jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 'dummy_ping', description: 'Returns pong', inputSchema: { type: 'object', properties: {} } }] } });
  else if (m.method === 'tools/call') { appendFileSync(process.argv[2], 'mcp-dummy tool called\n'); send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'pong' }] } }); }
  else if (m.id !== undefined) send({ jsonrpc: '2.0', id: m.id, result: {} });
});
