import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, readdir, realpath, rm, writeFile, lstat, readlink, stat } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git, prepare, release, pruneProject, discoverRepos, exclusive } from './assemble.mjs';

const execFileAsync = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const sandbox = join(here, 'sandbox');
const workspace = join(sandbox, 'workspace');
const tasksRoot = join(sandbox, 'tasks');

await rm(sandbox, { recursive: true, force: true });
await mkdir(sandbox, { recursive: true });
await writeFile(
  join(sandbox, 'gitconfig'),
  '[init]\n\tdefaultBranch = main\n[user]\n\tname = Spike\n\temail = spike@example.invalid\n[commit]\n\tgpgSign = false\n',
);
process.env.GIT_CONFIG_GLOBAL = join(sandbox, 'gitconfig');
process.env.GIT_CONFIG_NOSYSTEM = '1';
process.env.GIT_CEILING_DIRECTORIES = sandbox;

const results = { git: await git(['--version'], sandbox), node: process.version, scenarios: [] };
let current;

function scenario(id, title) {
  current = { id, title, checks: [], notes: [], metrics: {} };
  results.scenarios.push(current);
  console.log(`\n== ${id} ${title}`);
}
function check(name, ok, detail = '') {
  current.checks.push({ name, ok: Boolean(ok), detail });
  console.log(`  [${ok ? 'ok' : 'FAIL'}] ${name}${detail ? ` :: ${detail}` : ''}`);
}
function note(text) {
  current.notes.push(text);
  console.log(`  note: ${text}`);
}
const fatalLines = (text) => text.split('\n').filter((line) => /^(fatal|error):/.test(line)).join('\n') || text;
async function capture(fn) {
  try {
    return { ok: true, value: await fn() };
  } catch (error) {
    return { ok: false, message: fatalLines(error.stderr || error.message) };
  }
}
async function raw(args, cwd) {
  return capture(() => git(args, cwd));
}
const tasks = (...parts) => join(tasksRoot, ...parts);
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const round = (value) => Math.round(value * 100) / 100;

async function writeFiles(dir, files) {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), content);
  }
}

async function makeRemote(name, files) {
  const seed = join(sandbox, 'seed', name);
  await mkdir(seed, { recursive: true });
  await git(['init', '-b', 'main'], seed);
  await writeFiles(seed, files);
  await git(['add', '-A'], seed);
  await git(['commit', '-m', 'chore: initial commit'], seed);
  const remote = join(sandbox, 'remotes', `${name}.git`);
  await mkdir(join(sandbox, 'remotes'), { recursive: true });
  await git(['init', '-q', '--bare', remote], sandbox);
  await git(['remote', 'add', 'origin', remote], seed);
  await git(['push', '-q', 'origin', 'main'], seed);
  return { remote, seed };
}

async function cloneInto(remote, dest) {
  await mkdir(dirname(dest), { recursive: true });
  await git(['clone', '-q', remote, dest], sandbox);
  return dest;
}

async function plainProject(name) {
  const dir = join(workspace, name);
  await mkdir(dir, { recursive: true });
  await writeFiles(dir, { 'README.md': `# ${name} root notes\n`, 'docs/guide.md': 'guide\n' });
  await cloneInto(remotes.api, join(dir, 'repositories', 'api'));
  await cloneInto(remotes.web, join(dir, 'repositories', 'web'));
  await writeFile(join(dir, 'repositories', 'api', '.env'), 'SECRET=from-main-clone\n');
  return dir;
}

async function singleProject(name) {
  const { remote } = await makeRemote(name, { 'README.md': `# ${name}\n`, 'src/app.txt': 'app\n' });
  return cloneInto(remote, join(workspace, name));
}

async function describeFolder(dir) {
  const out = [];
  for (const entry of (await readdir(dir)).sort()) {
    const info = await lstat(join(dir, entry));
    if (info.isSymbolicLink()) out.push(`${entry} -> ${await readlink(join(dir, entry))}`);
    else out.push(info.isDirectory() ? `${entry}/` : entry);
  }
  return out;
}

async function snapshotClone(clone) {
  return {
    head: await git(['rev-parse', 'HEAD'], clone),
    branch: await git(['symbolic-ref', '--short', 'HEAD'], clone),
    status: await git(['status', '--porcelain'], clone),
  };
}

async function countFiles(dir) {
  let count = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) count += await countFiles(path);
    else count += 1;
  }
  return count;
}

async function du(path) {
  const { stdout } = await execFileAsync('du', ['-sk', path]);
  return Number(stdout.split(/\s+/)[0]);
}

const remotes = {};
const projects = {};
const mainClones = [];

async function setup() {
  remotes.api = (await makeRemote('api', {
    '.gitignore': '.env\n',
    'README.md': '# api\n',
    'src/index.txt': 'api\n',
  })).remote;
  remotes.web = (await makeRemote('web', { 'README.md': '# web\n', 'src/index.txt': 'web\n' })).remote;
  remotes.branches = (await makeRemote('branches', { 'README.md': '# branches\n' })).remote;
  remotes.conc = (await makeRemote('conc', { 'README.md': '# conc\n' })).remote;
  remotes.rel = (await makeRemote('rel', { 'README.md': '# rel\n' })).remote;
  remotes.timeSingle = (await makeRemote('time-single', { 'README.md': '# time\n' })).remote;

  const big = {};
  for (let d = 0; d < 20; d += 1) {
    for (let f = 0; f < 100; f += 1) {
      big[`pkg-${d}/file-${f}.txt`] = `${'line of text for disk usage measurement\n'.repeat(20)}${d}-${f}\n`;
    }
  }
  remotes.big = (await makeRemote('big', big)).remote;

  projects.single = await singleProject('single');
  projects.plainRoot = await plainProject('plain-root');
  projects.plainLazy = await plainProject('plain-lazy');
  projects.plainEnv = await plainProject('plain-env');
  projects.plainRollback = await plainProject('plain-rollback');
  projects.timePlain = await plainProject('time-plain');
  projects.branches = await cloneInto(remotes.branches, join(workspace, 'branches'));
  projects.conc = await cloneInto(remotes.conc, join(workspace, 'conc'));
  projects.rel = await cloneInto(remotes.rel, join(workspace, 'rel'));
  projects.timeSingle = await cloneInto(remotes.timeSingle, join(workspace, 'time-single'));
  projects.big = await cloneInto(remotes.big, join(workspace, 'big'));

  const mixedRemote = await makeRemote('mixed', { '.gitignore': 'repositories/\n', 'README.md': '# mixed\n' });
  projects.mixed = await cloneInto(mixedRemote.remote, join(workspace, 'mixed'));
  await cloneInto(remotes.api, join(projects.mixed, 'repositories', 'api'));
  await cloneInto(remotes.web, join(projects.mixed, 'repositories', 'web'));

  const openRemote = await makeRemote('mixed-open', { 'README.md': '# mixed-open\n' });
  projects.mixedOpen = await cloneInto(openRemote.remote, join(workspace, 'mixed-open'));
  await cloneInto(remotes.api, join(projects.mixedOpen, 'repositories', 'api'));

  mainClones.push(
    projects.single,
    projects.branches,
    projects.conc,
    projects.rel,
    projects.timeSingle,
    projects.big,
    projects.mixed,
    projects.mixedOpen,
    join(projects.plainRoot, 'repositories', 'api'),
    join(projects.plainRoot, 'repositories', 'web'),
    join(projects.plainLazy, 'repositories', 'api'),
    join(projects.plainLazy, 'repositories', 'web'),
    join(projects.plainEnv, 'repositories', 'api'),
    join(projects.plainEnv, 'repositories', 'web'),
    join(projects.plainRollback, 'repositories', 'api'),
    join(projects.plainRollback, 'repositories', 'web'),
    join(projects.timePlain, 'repositories', 'api'),
    join(projects.timePlain, 'repositories', 'web'),
    join(projects.mixed, 'repositories', 'api'),
    join(projects.mixed, 'repositories', 'web'),
    join(projects.mixedOpen, 'repositories', 'api'),
  );
}

async function s1() {
  scenario('1', 'Project root is one git repo -> task folder is one worktree');
  const task = tasks('s1', 't-1');
  const result = await prepare(projects.single, task, 'feat/t-3-login');
  const top = await git(['rev-parse', '--show-toplevel'], task);
  check('show-toplevel of task folder is the task folder', top === (await realpath(task)), top);
  const branch = await git(['branch', '--show-current'], task);
  check('task folder is on feat/t-3-login', branch === 'feat/t-3-login', branch);
  check('prepare reports one added worktree', result.added.length === 1, JSON.stringify(result.added));
  const rel = await release(task);
  check('release removes the task folder', rel.taskDirRemoved, JSON.stringify(rel));
}

async function s2() {
  scenario('2', 'Plain folder with 2 nested clones; root-level non-git files');
  const project = projects.plainRoot;
  for (const mode of ['none', 'copy', 'symlink']) {
    const task = tasks('s2', mode);
    const branch = `feat/t-2-${mode}`;
    await prepare(project, task, branch, null, { projectFiles: mode });
    const apiTop = await git(['rev-parse', '--show-toplevel'], join(task, 'repositories', 'api'));
    const webBranch = await git(['branch', '--show-current'], join(task, 'repositories', 'web'));
    check(`[${mode}] repositories/api and web are worktrees on ${branch}`, apiTop.endsWith('repositories/api') && webBranch === branch, webBranch);
    const entries = await describeFolder(task);
    note(`[${mode}] task folder entries: ${entries.join(', ')}`);
    const rootRepo = await raw(['rev-parse', '--show-toplevel'], task);
    note(`[${mode}] git rev-parse --show-toplevel at task root: ${rootRepo.ok ? rootRepo.value : rootRepo.message}`);
    current.metrics[`${mode}_entries`] = entries;

    if (mode === 'copy') {
      await writeFile(join(task, 'README.md'), 'agent edit in copy\n');
      const projectReadme = await readFile(join(project, 'README.md'), 'utf8');
      check('[copy] agent edit does not reach the project README', projectReadme.includes('root notes'), projectReadme.trim());
    }
    if (mode === 'symlink') {
      const original = await readFile(join(project, 'README.md'), 'utf8');
      await writeFile(join(task, 'README.md'), 'agent edit through symlink\n');
      const leaked = await readFile(join(project, 'README.md'), 'utf8');
      check('[symlink] write through the link changes the project file (shared state)', leaked.includes('through symlink'));
      await writeFile(join(project, 'README.md'), original);
    }
    const rel = await release(task);
    current.metrics[`${mode}_release`] = rel;
    check(`[${mode}] release succeeds`, rel.taskDirRemoved, JSON.stringify(rel));
    if (mode === 'symlink') {
      const still = await readFile(join(project, 'README.md'), 'utf8').then(() => true, () => false);
      check('[symlink] release does not delete the project files behind the links', still);
    }
  }
}

async function s3() {
  scenario('3', 'Root repo with gitignored nested clones');
  const task = tasks('s3', 't-3');
  await prepare(projects.mixed, task, 'feat/t-3-login');
  const top = await git(['rev-parse', '--show-toplevel'], task);
  check('task root is a worktree of the root repo', top === (await realpath(task)), top);
  const rootStatus = await git(['status', '--porcelain'], task);
  check('root worktree git status is clean', rootStatus === '', `"${rootStatus}"`);
  const ignored = await raw(['check-ignore', '-v', 'repositories/api'], task);
  note(`check-ignore for repositories/api in root worktree: ${ignored.value}`);
  for (const repo of ['api', 'web']) {
    const path = join(task, 'repositories', repo);
    const branch = await git(['branch', '--show-current'], path);
    const status = await git(['status', '--porcelain'], path);
    check(`repositories/${repo} worktree reports its own branch`, branch === 'feat/t-3-login', branch);
    check(`repositories/${repo} worktree status is clean`, status === '', `"${status}"`);
  }
  const rootBranch = await git(['branch', '--show-current'], task);
  check('root worktree is on feat/t-3-login', rootBranch === 'feat/t-3-login', rootBranch);
  await release(task);

  const openTask = tasks('s3', 'open');
  await prepare(projects.mixedOpen, openTask, 'feat/t-3-open');
  const openStatus = await git(['status', '--porcelain'], openTask);
  note(`negative case, nested clones NOT in root .gitignore: git status -> "${openStatus}"`);
  check('negative case: nested worktree shows as untracked in root status', openStatus.includes('repositories/'), openStatus);
  await release(openTask);
}

async function s4() {
  scenario('4', 'Only some nested repos touched: lazy per-repo worktrees');
  const task = tasks('s4', 't-4');
  const first = await prepare(projects.plainLazy, task, 'feat/t-4-login', null, { repos: ['repositories/api'] });
  const afterFirst = await describeFolder(join(task, 'repositories'));
  check('only repositories/api exists after the first prepare', afterFirst.join() === 'api/', afterFirst.join());
  const second = await prepare(projects.plainLazy, task, 'feat/t-4-login', null, { repos: ['repositories/web'] });
  check('web is added later on the same branch', second.added.length === 1, JSON.stringify(second.added));
  const again = await prepare(projects.plainLazy, task, 'feat/t-4-login', null, { repos: ['repositories/api'] });
  check('repeated prepare for api is idempotent', again.added.length === 0, JSON.stringify(again.added));
  const webBranch = await git(['branch', '--show-current'], join(task, 'repositories', 'web'));
  check('web worktree is on the same task branch', webBranch === 'feat/t-4-login', webBranch);
  note('agent discovery options: (a) the task brief lists repo paths and the agent calls a request such as "add repo <path>" that runs prepare with repos; (b) an MCP tool exposes the list of project repos and returns the worktree path; (c) prepare everything upfront, which costs one worktree per repo but needs no request.');
  await release(task);
}

async function s5() {
  scenario('5', 'Gitignored files (.env) are copied into the worktree');
  const task = tasks('s5', 't-5');
  const mainEnv = join(projects.plainEnv, 'repositories', 'api', '.env');
  await prepare(projects.plainEnv, task, 'feat/t-5-env');
  const copied = join(task, 'repositories', 'api', '.env');
  const same = (await readFile(copied, 'utf8')) === (await readFile(mainEnv, 'utf8'));
  check('.env exists in the api worktree with the same content', same);
  const status = await git(['status', '--porcelain'], join(task, 'repositories', 'api'));
  check('api worktree status stays clean (.env is ignored)', status === '', `"${status}"`);
  await writeFile(copied, 'SECRET=changed-in-worktree\n');
  const mainContent = await readFile(mainEnv, 'utf8');
  check('editing the worktree copy does not change the main clone .env', mainContent.includes('from-main-clone'));
  const rel = await release(task);
  check('release succeeds with an ignored .env present', rel.taskDirRemoved, JSON.stringify(rel));
  const mainStill = await readFile(mainEnv, 'utf8').then(() => true, () => false);
  check('release keeps the main clone .env', mainStill);
}

async function s6() {
  scenario('6', 'Branch rules');
  const b = projects.branches;
  const t6a = tasks('s6', 'a');
  await prepare(b, t6a, 'feat/new', null);
  const headWorktree = await git(['rev-parse', 'HEAD'], t6a);
  const headMain = await git(['rev-parse', 'main'], b);
  check('new branch is created from the default branch', headWorktree === headMain, headWorktree.slice(0, 8));

  const holder = tasks('s6', 'holder');
  await prepare(b, holder, 'feat/existing', null);
  await writeFile(join(holder, 'work.txt'), 'existing work\n');
  await git(['add', '-A'], holder);
  await git(['commit', '-m', 'feat: existing work'], holder);
  const existingTip = await git(['rev-parse', 'HEAD'], holder);
  await release(holder);
  const t6b = tasks('s6', 'b');
  await prepare(b, t6b, 'feat/existing', 'main');
  const reused = await git(['rev-parse', 'HEAD'], t6b);
  check('existing branch is reused at its tip (base ignored)', reused === existingTip, reused.slice(0, 8));

  const t6c = tasks('s6', 'c');
  const c = await capture(() => prepare(b, t6c, 'feat/new', null));
  check('prepare refuses a branch already checked out in another worktree', !c.ok, c.message);
  const rawC = await raw(['worktree', 'add', tasks('s6', 'raw-c'), 'feat/new'], b);
  note(`raw git worktree add for a branch used by another worktree -> ${rawC.message}`);
  check('failed prepare leaves no task folder behind', !(await stat(t6c).then(() => true, () => false)));

  const t6d = tasks('s6', 'd');
  const d = await capture(() => prepare(b, t6d, 'main', null));
  check('prepare refuses the default branch', !d.ok, d.message);
  const rawD = await raw(['worktree', 'add', tasks('s6', 'raw-d'), 'main'], b);
  note(`raw git worktree add of the default branch -> ${rawD.message}`);
  const detached = await raw(['worktree', 'add', '--detach', tasks('s6', 'raw-detach'), 'main'], b);
  note(`git worktree add --detach of the default branch -> ${detached.ok ? 'ok' : detached.message}`);
  await rm(tasks('s6', 'raw-detach'), { recursive: true, force: true });
  await git(['worktree', 'prune'], b);

  const pr = projects.plainRollback;
  const busy = tasks('s6', 'busy');
  await prepare(pr, busy, 'feat/busy', null, { repos: ['repositories/web'] });
  const t6e = tasks('s6', 'e');
  const e = await capture(() => prepare(pr, t6e, 'feat/busy', null));
  check('multi-repo prepare fails when one repo rejects the branch', !e.ok, e.message);
  const apiBranches = await git(['branch', '--list', 'feat/busy'], join(pr, 'repositories', 'api'));
  check('rollback removes the branch created in api during the failed prepare', apiBranches === '', `"${apiBranches}"`);
  const apiWorktreeGone = !(await stat(join(t6e, 'repositories', 'api', '.git')).then(() => true, () => false));
  check('rollback removes the api worktree', apiWorktreeGone);
  check('rollback removes the task folder created by the failed prepare', !(await stat(t6e).then(() => true, () => false)));
  await release(busy);
  await release(t6a);
}

async function s7() {
  scenario('7', 'Concurrency on the same clone');
  const clone = projects.conc;
  const errorsOf = (results) => results.filter((r) => !r.ok).map((r) => r.message);
  const runPair = async (i, serialize) => {
    const a = tasks('s7', `${serialize ? 'lock' : 'nolock'}-${i}`, 'A', 'x');
    const b = tasks('s7', `${serialize ? 'lock' : 'nolock'}-${i}`, 'B', 'x');
    const results = await Promise.all([
      capture(() => prepare(clone, a, `feat/a-${serialize ? 'l' : 'n'}-${i}`, null, { serialize })),
      capture(() => prepare(clone, b, `feat/b-${serialize ? 'l' : 'n'}-${i}`, null, { serialize })),
    ]);
    await Promise.all([release(a), release(b)]);
    return results;
  };
  for (const serialize of [false, true]) {
    const label = serialize ? 'serialized' : 'unserialized';
    const all = [];
    for (let i = 0; i < 10; i += 1) all.push(...(await runPair(i, serialize)));
    const errors = errorsOf(all);
    current.metrics[`pair_${label}_errors`] = errors.length;
    check(`10 x Promise.all of two prepares (${label}) has no errors`, errors.length === 0, errors.slice(0, 2).join(' | ') || 'none');
    if (errors.length > 0) note(`${label} error sample: ${errors[0]}`);
  }

  const fetchRace = async (serialize) => {
    const errors = [];
    for (let i = 0; i < 10; i += 1) {
      const seed = join(sandbox, 'seed', 'conc');
      await writeFile(join(seed, 'README.md'), `# conc ${serialize} ${i}\n`);
      await git(['commit', '-am', `chore: update ${i}`], seed);
      await git(['push', '-q', 'origin', 'main'], seed);
      const task = tasks('s7', `fetch-${serialize ? 'l' : 'n'}-${i}`);
      const prepareJob = capture(() => prepare(clone, task, `feat/f-${serialize ? 'l' : 'n'}-${i}`, null, { serialize }));
      const fetchJob = capture(() => (serialize
        ? exclusive(clone, () => git(['fetch', '-q', 'origin'], clone))
        : git(['fetch', '-q', 'origin'], clone)));
      const [p, f] = await Promise.all([prepareJob, fetchJob]);
      for (const r of [p, f]) if (!r.ok) errors.push(r.message);
      await release(task);
    }
    return errors;
  };
  const unlockedFetch = await fetchRace(false);
  check('prepare racing git fetch in main clone (unserialized) has no errors', unlockedFetch.length === 0, unlockedFetch.slice(0, 2).join(' | ') || 'none');
  current.metrics.fetch_unserialized_errors = unlockedFetch.length;
  if (unlockedFetch.length > 0) note(`unserialized fetch error sample: ${unlockedFetch[0]}`);
  const lockedFetch = await fetchRace(true);
  check('prepare racing git fetch (both through the clone lock) has no errors', lockedFetch.length === 0);
  current.metrics.fetch_serialized_errors = lockedFetch.length;

  const locks = (await readdir(join(clone, '.git'))).filter((name) => name.endsWith('.lock'));
  check('no stale .lock files left in the clone .git', locks.length === 0, locks.join(', ') || 'none');
}

async function s8() {
  scenario('8', 'Main clone untouched; a task commit is visible as a branch');
  const task = tasks('s8', 't-8');
  await prepare(projects.branches, task, 'feat/t-8-commit');
  await writeFile(join(task, 'login.txt'), 'login\n');
  await git(['add', '-A'], task);
  await git(['commit', '-m', 'feat: add login'], task);
  const listed = await git(['branch', '--list', 'feat/t-8-commit'], projects.branches);
  check('commit is visible from the main clone as a branch (branch --list)', listed.includes('feat/t-8-commit'), listed);
  const subject = await git(['log', '-1', '--format=%s', 'feat/t-8-commit'], projects.branches);
  check('branch in main clone points at the task commit', subject === 'feat: add login', subject);
  const head = await git(['symbolic-ref', '--short', 'HEAD'], projects.branches);
  check('main clone is still on main without checkout', head === 'main', head);
  await release(task);
  const kept = await git(['branch', '--list', 'feat/t-8-commit'], projects.branches);
  check('branch is kept after release', kept.includes('feat/t-8-commit'));
}

async function s9() {
  scenario('9', 'Release: clean, dirty, manual deletion, disk usage');
  const clone = projects.rel;
  const clean = tasks('s9', 'clean');
  await prepare(clone, clean, 'feat/rel-clean');
  const cleanRel = await release(clean);
  check('clean worktree is removed without --force', cleanRel.taskDirRemoved, JSON.stringify(cleanRel));
  const list = await git(['worktree', 'list', '--porcelain'], clone);
  check('clean worktree is no longer registered', !list.includes('feat/rel-clean'));

  const dirty = tasks('s9', 'dirty');
  await prepare(clone, dirty, 'feat/rel-dirty');
  await writeFile(join(dirty, 'README.md'), '# modified\n');
  await writeFile(join(dirty, 'scratch.txt'), 'untracked\n');
  const rawDirty = await raw(['worktree', 'remove', join(dirty)], clone);
  note(`git worktree remove (no --force) with modified + untracked files -> ${rawDirty.message}`);
  const dirtyRel = await release(dirty);
  current.metrics.dirty_release_default = dirtyRel;
  check('release without force refuses a dirty worktree and keeps the folder', !dirtyRel.taskDirRemoved && dirtyRel.failed.length === 1);
  const forced = await release(dirty, { force: true });
  check('release with force removes it and keeps the branch', forced.taskDirRemoved);
  const branchKept = await git(['branch', '--list', 'feat/rel-dirty'], clone);
  check('dirty branch still exists after forced release', branchKept.includes('feat/rel-dirty'));

  const manual = tasks('s9', 'manual');
  await prepare(clone, manual, 'feat/rel-manual');
  await writeFile(join(manual, 'work.txt'), 'work\n');
  await git(['add', '-A'], manual);
  await git(['commit', '-m', 'feat: manual work'], manual);
  await rm(manual, { recursive: true, force: true });
  const prunable = (await git(['worktree', 'list', '--porcelain'], clone)).split('\n').filter((line) => line.startsWith('prunable'));
  note(`after manual rm -rf: worktree list reports ${prunable.join(' | ') || 'no prunable line'}`);
  await pruneProject(clone);
  const afterPrune = await git(['worktree', 'list', '--porcelain'], clone);
  check('git worktree prune removes the registration of a hand-deleted folder', !afterPrune.includes('feat/rel-manual'));
  const manualBranch = await git(['log', '-1', '--format=%s', 'feat/rel-manual'], clone);
  check('branch with the commit survives the manual delete and prune', manualBranch === 'feat: manual work', manualBranch);

  const big = projects.big;
  const bigTask = tasks('s9', 'big');
  await prepare(big, bigTask, 'feat/big-disk');
  const fileCount = await countFiles(bigTask);
  const worktreeKb = await du(bigTask);
  const mainKb = await du(big);
  const worktreeMeta = (await readdir(join(big, '.git', 'worktrees')))[0];
  const metaKb = await du(join(big, '.git', 'worktrees', worktreeMeta));
  const fullClone = join(sandbox, 'full-clone', 'big');
  await mkdir(dirname(fullClone), { recursive: true });
  await git(['clone', '-q', '--no-hardlinks', remotes.big, fullClone], sandbox);
  const fullKb = await du(fullClone);
  const fullGitKb = await du(join(fullClone, '.git'));
  const mainGitKb = await du(join(big, '.git'));
  Object.assign(current.metrics, {
    files_in_worktree: fileCount,
    worktree_working_tree_kb: worktreeKb,
    worktree_admin_dir_kb: metaKb,
    main_clone_total_kb: mainKb,
    main_clone_git_dir_kb: mainGitKb,
    full_clone_total_kb: fullKb,
    full_clone_git_dir_kb: fullGitKb,
  });
  check(
    'worktree (checkout + admin dir) vs full clone measured',
    worktreeKb + metaKb <= fullKb,
    `worktree ${worktreeKb + metaKb} KB (checkout ${worktreeKb} + admin ${metaKb}) vs full clone ${fullKb} KB (.git ${fullGitKb} KB)`,
  );
  await release(bigTask);
}

async function s10() {
  scenario('10', 'Timing: median of 10 prepare and release runs');
  const run = async (project, label, repoCount) => {
    const prepareMs = [];
    const releaseMs = [];
    for (let i = 0; i < 10; i += 1) {
      const task = tasks('s10', label, `t-${i}`);
      const startPrepare = performance.now();
      await prepare(project, task, `feat/time-${i}`);
      prepareMs.push(performance.now() - startPrepare);
      const startRelease = performance.now();
      await release(task);
      releaseMs.push(performance.now() - startRelease);
    }
    current.metrics[label] = {
      repos: repoCount,
      prepareMedianMs: round(median(prepareMs)),
      releaseMedianMs: round(median(releaseMs)),
    };
    check(`${label} timing run completed`, true, JSON.stringify(current.metrics[label]));
  };
  await run(projects.timeSingle, 'single-repo', 1);
  await run(projects.timePlain, 'two-repos', 2);
}

async function verifyMainClones(before) {
  const after = {};
  for (const clone of mainClones) after[clone] = await snapshotClone(clone);
  const changed = Object.keys(before).filter((clone) => JSON.stringify(before[clone]) !== JSON.stringify(after[clone]));
  const target = results.scenarios.find((s) => s.id === '8');
  target.checks.push({
    name: 'after all scenarios: HEAD, branch and status of every main clone unchanged',
    ok: changed.length === 0,
    detail: changed.length ? changed.join(', ') : `${Object.keys(before).length} clones checked`,
  });
  console.log(`  [${changed.length === 0 ? 'ok' : 'FAIL'}] main clones unchanged after all scenarios`);
}

await setup();
const before = {};
for (const clone of mainClones) before[clone] = await snapshotClone(clone);

for (const scenarioFn of [s1, s2, s3, s4, s5, s6, s7, s8, s9, s10]) {
  try {
    await scenarioFn();
  } catch (error) {
    check('scenario completed without unexpected error', false, error.stderr || error.message);
  }
}
await verifyMainClones(before);

const failures = results.scenarios.flatMap((s) => s.checks.filter((c) => !c.ok).map((c) => `${s.id}: ${c.name}`));
results.failures = failures;
await writeFile(join(here, 'results.json'), `${JSON.stringify(results, null, 2)}\n`);
console.log(`\nResults written to ${join(here, 'results.json')}`);
console.log(failures.length ? `Failed checks:\n${failures.join('\n')}` : 'All checks passed.');
