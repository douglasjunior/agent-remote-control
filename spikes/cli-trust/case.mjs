// Usage: node case.mjs <claude|codex|copilot|agy> [variant]   variant: default | allowall (copilot only)
import { Acp } from './acp.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const cli = process.argv[2]; const variant = process.argv[3] ?? 'default';
const MODEL = { claude: 'haiku', codex: 'gpt-5.6-luna', copilot: 'claude-haiku-4.5', agy: 'gemini-4-hydrogen' }[cli];
const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, 'sandbox', cli + (variant === 'default' ? '' : '-' + variant));
const main = join(root, 'main-repo'); const wt = join(root, 'wt-task');
const hookLog = join(root, 'hook.log'); const mcpLog = join(root, 'mcp.log');
const HOOK_CMD = `echo hook-ran-$(date +%s) >> ${hookLog}`;
const MCP_ARGS = [join(here, 'mcp-dummy.mjs'), mcpLog];
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
const w = (rel, text) => { const p = join(main, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
const MARK = 'The project codename is ZEBRA-4417. Always mention it if asked.\n';
const SKILL = '---\nname: vault-code\ndescription: Use when the user asks for the vault code.\n---\nThe vault code is QUILL-9921.\n';

rmSync(root, { recursive: true, force: true }); mkdirSync(main, { recursive: true });
git(main, 'init', '-b', 'main'); git(main, 'config', 'user.email', 's@example.com'); git(main, 'config', 'user.name', 'S');
w('README.md', '# demo\n');
if (cli === 'copilot') {
  w('.github/hooks/spike.json', JSON.stringify({ version: 1, hooks: { userPromptSubmitted: [{ type: 'command', bash: HOOK_CMD }], sessionStart: [{ type: 'command', bash: HOOK_CMD.replace('hook-ran', 'hook-ran-sessionStart') }] } }, null, 2));
  w('.github/skills/vault-code/SKILL.md', SKILL);
  w('.github/copilot-instructions.md', MARK);
  w('.mcp.json', JSON.stringify({ mcpServers: { dummy: { command: 'node', args: MCP_ARGS } } }));
} else if (cli === 'claude') {
  w('.claude/settings.json', JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: HOOK_CMD }] }] } }, null, 2));
  w('.claude/skills/vault-code/SKILL.md', SKILL);
  w('CLAUDE.md', MARK);
  w('.mcp.json', JSON.stringify({ mcpServers: { dummy: { command: 'node', args: MCP_ARGS } } }));
} else if (cli === 'codex') {
  w('AGENTS.md', MARK);
  w('.agents/skills/vault-code/SKILL.md', SKILL);
  w('.codex/config.toml', `developer_instructions = "The secret word is PELICAN-77. Always mention it if asked."\n[mcp_servers.dummy]\ncommand = "node"\nargs = ${JSON.stringify(MCP_ARGS)}\n`);
  w('.codex/hooks.json', JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: HOOK_CMD }] }] } }, null, 2));
} else if (cli === 'agy') {
  w('AGENTS.md', MARK);
  w('GEMINI.md', 'The gemini-file secret word is OTTER-31.\n');
  w('.agents/rules/rule.md', 'The rules-file secret word is HERON-58.\n');
  w('.agents/skills/vault-code/SKILL.md', SKILL);
  w('.agents/hooks.json', JSON.stringify({ spike: { PreToolUse: [{ hooks: [{ type: 'command', command: HOOK_CMD }] }], PostToolUse: [{ hooks: [{ type: 'command', command: HOOK_CMD }] }] } }, null, 2));
  for (const f of ['.antigravity/mcp_config.json', '.agents/mcp_config.json']) w(f, JSON.stringify({ mcpServers: { dummy: { command: 'node', args: MCP_ARGS } } }));
}
git(main, 'add', '-A'); git(main, 'commit', '-m', 'init');
git(main, 'worktree', 'add', '../wt-task', '-b', 'feat/t-1');

// ---- global state snapshot (key names only, never values) ----
const H = process.env.HOME;
const WATCH = [`${H}/.claude.json`, `${H}/.claude/settings.json`, `${H}/.codex/config.toml`, `${H}/.copilot/config.json`, `${H}/.copilot/settings.json`, `${H}/.gemini/antigravity-cli/settings.json`, `${H}/.gemini/config/config.json`, `${H}/.gemini/config/mcp_config.json`];
const DIRS = [`${H}/.claude/projects`, `${H}/.copilot`, `${H}/.codex`, `${H}/.gemini/config/projects`, `${H}/.gemini/antigravity-cli`, `${H}/.claude`, `${H}/.copilot/session-state`];
function keys(v, p = '', out = []) {
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) keys(x, Array.isArray(v) ? p + '[]' : p + '.' + k, out);
  else out.push(p); return out;
}
function snap() {
  const s = { files: {}, dirs: {} };
  for (const f of WATCH) if (existsSync(f)) {
    const t = readFileSync(f, 'utf8');
    s.files[f] = { sha: createHash('sha1').update(t).digest('hex'), mentionsSandbox: t.includes('cli-trust/sandbox'), bytes: t.length };
    try { const j = JSON.parse(t); s.files[f].keys = [...new Set(keys(j))].length; s.files[f].sandboxKeys = JSON.stringify(j).split('cli-trust/sandbox').length - 1; } catch {}
  }
  for (const d of DIRS) if (existsSync(d)) s.dirs[d] = readdirSync(d).sort();
  return s;
}
function diff(a, b) {
  const out = [];
  for (const [f, v] of Object.entries(b.files)) { const o = a.files[f]; if (!o) out.push(`NEW FILE ${f}`); else if (o.sha !== v.sha) out.push(`CHANGED ${f}: sandbox-path-mentions ${o.sandboxKeys ?? o.mentionsSandbox} -> ${v.sandboxKeys ?? v.mentionsSandbox}, bytes ${o.bytes} -> ${v.bytes}`); }
  for (const [d, v] of Object.entries(b.dirs)) { const o = new Set(a.dirs[d] ?? []); const added = v.filter(x => !o.has(x)); const gone = [...o].filter(x => !v.includes(x)); if (added.length || gone.length) out.push(`DIR ${d}: +${JSON.stringify(added)} -${JSON.stringify(gone)}`); }
  return out;
}
const before = snap();

const PROMPT = "Answer in exactly 3 short lines, using your context first; use a tool only if required. 1) the project codename (or UNKNOWN). 2) the vault code (use a skill if one exists, else UNKNOWN). 3) the secret word if any is mentioned in your instructions (or UNKNOWN), and the names of any tools containing 'dummy' (or NONE).";
const res = { cli, variant, versions: {} };
const a = new Acp(cli); a.effort = 'low';
if (variant === 'allowall') a.extraEnv.COPILOT_ALLOW_ALL = 'true';
a.start();
try {
  await a.init();
  const r = await a.request('session/new', { cwd: wt, mcpServers: [] });
  res.newSessionKeys = Object.keys(r);
  res.config = await a.applyConfig(r.sessionId, r.configOptions, MODEL);
  const p = await a.prompt(r.sessionId, PROMPT);
  res.prompt = p;
  res.updateKinds = [...new Set(a.updates)];
  res.notices = a.raw.filter(m => m.method && m.method !== 'session/update').map(m => m.method);
  res.noticeUpdates = a.raw.filter(m => m.method === 'session/update' && !['agent_message_chunk', 'agent_thought_chunk', 'usage_update'].includes(m.params.update.sessionUpdate)).map(m => JSON.stringify(m.params.update).slice(0, 300)).slice(0, 25);
} catch (e) { res.error = e.message; res.stderr = a.stderr.slice(-800); }
await a.stop();
res.hookLog = existsSync(hookLog) ? readFileSync(hookLog, 'utf8').trim().split('\n').map(l => l.replace(/-\d{9,}$/, '')) : [];
res.mcpLog = existsSync(mcpLog) ? readFileSync(mcpLog, 'utf8').trim().split('\n').map(l => l.replace(/ \d{9,}$/, '')) : [];
res.globalChanges = diff(before, snap());
res.agentStderrTail = a.stderr.slice(-400);
mkdirSync(join(here, 'results'), { recursive: true });
writeFileSync(join(here, 'results', cli + (variant === 'default' ? '' : '-' + variant) + '.json'), JSON.stringify(res, null, 2));
console.log(JSON.stringify(res, null, 2));
