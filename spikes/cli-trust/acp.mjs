import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';

const SERVER = new URL('../../packages/server/', import.meta.url).pathname;
const req = createRequire(SERVER + 'package.json');
const HOST_ONLY = new Set(['DISCORD_BOT_TOKEN','DISCORD_GUILD_ID','WORKSPACE_DIR','DATA_DIR','PORT','PWD','OLDPWD','INIT_CWD','PROJECT_CWD']);

export const CLIS = {
  claude: { presets: [['mode', 'bypassPermissions']], spawn: env => {
    env.SLASH_COMMAND_TOOL_CHAR_BUDGET = '100000'; env.CLAUDE_CODE_EXECUTABLE = process.env.HOME + '/.local/bin/claude';
    return ['node', [req.resolve('@agentclientprotocol/claude-agent-acp/dist/index.js')]]; } },
  codex: { presets: [['mode', 'agent-full-access']], spawn: env => {
    env.CODEX_PATH = process.env.HOME + '/.local/bin/codex';
    return ['node', [req.resolve('@agentclientprotocol/codex-acp/dist/index.js')]]; } },
  copilot: { presets: [['permissions', 'on']], spawn: env => ['copilot', ['--acp', '--stdio']] },
  agy: { presets: [], spawn: env => ['agy', ['acp', '--process-per-session', '--dangerously-skip-permissions']] },
};

export class Acp {
  constructor(cli, log = () => {}) {
    this.cli = cli; this.log = log; this.id = 0; this.pending = new Map(); this.text = {}; this.updates = []; this.perms = []; this.stderr = ''; this.raw = []; this.extraEnv = {};
  }
  start() {
    const cwd = tmpdir();
    const env = {};
    for (const [k, v] of Object.entries(process.env)) if (!HOST_ONLY.has(k) && !k.startsWith('npm_')) env[k] = v;
    env.PWD = cwd; Object.assign(env, this.extraEnv);
    const [cmd, args] = CLIS[this.cli].spawn(env);
    this.proc = spawn(cmd, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc.stderr.on('data', d => { this.stderr += d; });
    this.exited = new Promise(r => this.proc.once('exit', (c, s) => { this.exitInfo = { c, s }; for (const p of this.pending.values()) p.reject(new Error('process exited ' + c + ' ' + s)); r(); }));
    createInterface({ input: this.proc.stdout }).on('line', l => this.onLine(l));
  }
  onLine(line) {
    let m; try { m = JSON.parse(line); } catch { return; }
    this.raw.push(m);
    if (m.id !== undefined && !m.method) {
      const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id);
      m.error ? p.reject(Object.assign(new Error(JSON.stringify(m.error)), { rpc: m.error })) : p.resolve(m.result);
    } else if (m.method === 'session/update') {
      const { sessionId, update } = m.params; this.updates.push(update.sessionUpdate);
      if (update.sessionUpdate === 'agent_message_chunk' && update.content?.type === 'text') this.text[sessionId] = (this.text[sessionId] ?? '') + update.content.text;
    } else if (m.method === 'session/request_permission') {
      this.perms.push(m.params.toolCall?.title ?? '?');
      const o = m.params.options; const pick = o.find(x => x.kind === 'allow_always') ?? o.find(x => x.kind === 'allow_once') ?? o[0];
      this.write({ jsonrpc: '2.0', id: m.id, result: { outcome: { outcome: 'selected', optionId: pick?.optionId } } });
    } else if (m.id !== undefined) {
      this.write({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'unsupported' } });
    }
  }
  write(o) { this.proc.stdin.write(JSON.stringify(o) + '\n'); }
  request(method, params, timeout = 180000) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('timeout ' + method)); }, timeout);
      this.pending.set(id, { resolve: v => { clearTimeout(t); resolve(v); }, reject: e => { clearTimeout(t); reject(e); } });
      this.write({ jsonrpc: '2.0', id, method, params });
    });
  }
  async init() {
    this.initResult = await this.request('initialize', { protocolVersion: 1, clientCapabilities: { session: { notices: {} } } });
    return this.initResult;
  }
  async applyConfig(sessionId, options, modelId) {
    const out = [];
    const want = [...CLIS[this.cli].presets];
    if (modelId) want.push(['model', modelId]);
    if (this.effort) want.push(['thought_level', this.effort]);
    for (const [cat, val] of want) {
      const opt = (options ?? []).find(o => o.category === cat);
      if (!opt) { out.push(`${cat}: no option`); continue; }
      try { const r = await this.request('session/set_config_option', { sessionId, configId: opt.id, value: val }); options = r.configOptions ?? options; out.push(`${cat}=${val} ok`); }
      catch (e) { out.push(`${cat}=${val} FAILED ${e.message}`); }
    }
    return out;
  }
  async newSession(cwd, modelId) {
    const r = await this.request('session/new', { cwd, mcpServers: [] });
    this.configOptions = r.configOptions;
    this.cfg = await this.applyConfig(r.sessionId, r.configOptions, modelId);
    return r.sessionId;
  }
  async loadSession(sessionId, cwd, modelId) {
    const r = await this.request('session/load', { sessionId, cwd, mcpServers: [] });
    this.cfg = await this.applyConfig(sessionId, r.configOptions, modelId);
    return r;
  }
  async prompt(sessionId, text) {
    this.text[sessionId] = ''; this.perms = [];
    const r = await this.request('session/prompt', { sessionId, prompt: [{ type: 'text', text }] }, 240000);
    return { reply: (this.text[sessionId] ?? '').trim(), stopReason: r.stopReason, perms: [...this.perms] };
  }
  async stop() { try { this.proc.kill('SIGTERM'); } catch {} await Promise.race([this.exited, new Promise(r => setTimeout(r, 3000))]); try { this.proc.kill('SIGKILL'); } catch {} }
}
