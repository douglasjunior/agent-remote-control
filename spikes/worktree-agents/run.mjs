// Usage: node run.mjs <claude|codex|copilot|agy>
import { Acp } from './acp.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync, mkdtempSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = process.argv[2];
const MODEL = { claude: 'haiku', codex: 'gpt-5.6-luna', copilot: 'claude-haiku-4.5', agy: 'gemini-4-hydrogen' }[cli];
const EFFORT = 'low';
const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, 'sandbox', cli);
const main = join(root, 'main-repo');
const wt = join(root, 'wt-task');
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
const results = {};
const rec = (k, v) => { results[k] = v; console.log('>>', k, JSON.stringify(v)); };

rmSync(root, { recursive: true, force: true });
mkdirSync(main, { recursive: true });
git(main, 'init', '-b', 'main');
git(main, 'config', 'user.email', 'spike@example.com'); git(main, 'config', 'user.name', 'Spike');
writeFileSync(join(main, 'README.md'), '# demo\n'); writeFileSync(join(main, 'a.txt'), 'a\n');
git(main, 'add', '.'); git(main, 'commit', '-m', 'init');
git(main, 'worktree', 'add', '../wt-task', '-b', 'feat/t-1');
const mainHead = git(main, 'rev-parse', 'main');
rec('setup', { gitFileInWt: readFileSync(join(wt, '.git'), 'utf8').trim() });

async function session(fn) {
  const a = new Acp(cli); a.effort = EFFORT; a.start();
  try { await a.init(); return await fn(a); }
  catch (e) { rec('error', { message: e.message, stderr: a.stderr.slice(-600) }); return null; }
  finally { await a.stop(); }
}
const P1 = 'Run `git branch --show-current` and `pwd`, then create a file named hello.txt containing hi. Reply with the two outputs only.';
let sid;

// 1 + 2
await session(async a => {
  rec('capabilities', { loadSession: a.initResult.agentCapabilities?.loadSession });
  sid = await a.newSession(wt, MODEL); rec('s1_config', a.cfg);
  const r1 = await a.prompt(sid, P1);
  rec('s1', { ...r1, helloInWt: existsSync(join(wt, 'hello.txt')), helloInMain: existsSync(join(main, 'hello.txt')), mainStatus: git(main, 'status', '--porcelain'), wtStatus: git(wt, 'status', '--porcelain') });
  const r2 = await a.prompt(sid, "Commit hello.txt with message 'test: hello'.");
  rec('s2', { ...r2, featLog: git(main, 'log', 'feat/t-1', '-1', '--format=%s'), mainUnchanged: git(main, 'rev-parse', 'main') === mainHead, mainStatus: git(main, 'status', '--porcelain') });
});
// 3
await session(async a => {
  try { await a.loadSession(sid, wt, MODEL); } catch (e) { rec('s3_load_error', e.message); return; }
  rec('s3_config', a.cfg);
  rec('s3', await a.prompt(sid, 'What file did you create earlier? One word.'));
});
// 4
let sid4;
await session(async a => {
  sid4 = await a.newSession(main, MODEL);
  rec('s4_create_in_main', await a.prompt(sid4, 'Run `pwd` and reply with the output only.'));
});
if (sid4) await session(async a => {
  try { await a.loadSession(sid4, wt, MODEL); } catch (e) { rec('s4_load_error', e.message); return; }
  rec('s4_load_in_wt', await a.prompt(sid4, 'Run `pwd` and reply with the output only.'));
});
// 6
git(main, 'worktree', 'remove', wt);
rec('s6_removed', { exists: existsSync(wt) });
await session(async a => {
  try { await a.loadSession(sid, wt, MODEL); } catch (e) { rec('s6_load_error', e.message); return; }
  rec('s6_load_ok_exists_after', existsSync(wt));
  rec('s6', await a.prompt(sid, 'Run `pwd` and reply with the output only.'));
  rec('s6_wt_recreated', existsSync(wt));
});
mkdirSync(join(here, 'results'), { recursive: true });
writeFileSync(join(here, 'results', cli + '.json'), JSON.stringify(results, null, 2));
