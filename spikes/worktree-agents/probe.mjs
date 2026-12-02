import { Acp } from './acp.mjs';
import { tmpdir } from 'node:os';
const cli = process.argv[2];
const a = new Acp(cli); a.start();
try {
  const i = await a.init();
  console.log(JSON.stringify({ agentCapabilities: i.agentCapabilities, agentInfo: i.agentInfo }, null, 1));
  const r = await a.request('session/new', { cwd: tmpdir(), mcpServers: [] });
  for (const o of r.configOptions ?? []) console.log(o.category, o.id, 'cur=', o.currentValue, JSON.stringify((o.options ?? []).flatMap(x => x.options ?? [x]).map(x => x.value)));
  await a.request('session/close', { sessionId: r.sessionId }).catch(() => {});
} catch (e) { console.log('ERR', e.message, a.stderr.slice(-500)); }
await a.stop();
