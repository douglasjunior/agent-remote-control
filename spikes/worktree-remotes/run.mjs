import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, rm, writeFile, readFile, lstat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepare, release } from '../worktree-layout/assemble.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SB = join(HERE, 'sandbox');
const execFileAsync = promisify(execFile);
const GH_REPO_SLUG = 'douglasjunior/agent-remote-control';

Object.assign(process.env, {
  GIT_CEILING_DIRECTORIES: SB,
  GIT_AUTHOR_NAME: 'Spike',
  GIT_AUTHOR_EMAIL: 'spike@example.invalid',
  GIT_COMMITTER_NAME: 'Spike',
  GIT_COMMITTER_EMAIL: 'spike@example.invalid',
  GIT_TERMINAL_PROMPT: '0',
  GH_PROMPT_DISABLED: '1',
  GH_NO_UPDATE_NOTIFIER: '1',
});
delete process.env.GH_REPO;

const log = [];
const checks = [];
const observations = {};

const rel = (p) => (p.startsWith(SB) ? `sandbox${p.slice(SB.length)}` : p);

async function sh(cmd, args, cwd) {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd,
      env: process.env,
      maxBuffer: 64 * 1024 * 1024,
    });
    return { exit: 0, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (error) {
    return {
      exit: typeof error.code === 'number' ? error.code : 1,
      stdout: String(error.stdout ?? '').trim(),
      stderr: String(error.stderr ?? error.message).trim(),
    };
  }
}

async function run(cwd, args, { cmd = 'git', label } = {}) {
  const result = await sh(cmd, args, cwd);
  log.push({
    label: label ?? `${cmd} ${args.join(' ')}`,
    cwd: rel(cwd),
    command: `${cmd} ${args.join(' ')}`,
    ...result,
  });
  return result;
}

function check(id, name, pass, detail) {
  checks.push({ id, name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${name}`);
}

async function exists(path) {
  return lstat(path).then(
    () => true,
    () => false,
  );
}

async function commitFiles(dir, files, message) {
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), content);
  }
  await run(dir, ['add', '-A']);
  return run(dir, ['commit', '-q', '-m', message]);
}

async function initRepo(dir, files = { 'README.md': '# app\n' }) {
  await mkdir(dir, { recursive: true });
  await run(dir, ['init', '-q', '-b', 'main']);
  await commitFiles(dir, files, 'chore: add readme');
}

async function withOrigin(bareDir, cloneDir, seedDir) {
  await mkdir(dirname(bareDir), { recursive: true });
  await run(SB, ['init', '--bare', '-q', '-b', 'main', bareDir], { label: `init bare ${rel(bareDir)}` });
  await initRepo(seedDir);
  await run(seedDir, ['remote', 'add', 'origin', bareDir]);
  await run(seedDir, ['push', '-q', '-u', 'origin', 'main']);
  await mkdir(dirname(cloneDir), { recursive: true });
  await run(dirname(cloneDir), ['clone', '-q', bareDir, cloneDir], { label: `clone ${rel(bareDir)} -> ${rel(cloneDir)}` });
}

async function snapshot(dir) {
  return {
    head: (await sh('git', ['rev-parse', 'HEAD'], dir)).stdout,
    branch: (await sh('git', ['symbolic-ref', '--short', 'HEAD'], dir)).stdout,
    status: (await sh('git', ['status', '--porcelain'], dir)).stdout,
  };
}

const sameSnapshot = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Scenario 1: push from a task worktree to a local bare origin.
async function scenario1() {
  const base = join(SB, 'c1');
  const bare = join(base, 'origin', 'app.git');
  const main = join(base, 'app');
  await withOrigin(bare, main, join(base, 'seed-app'));
  const before = await snapshot(main);

  const { task } = await prepare(main, join(base, 'tasks', 't-1'), 'feat/t-1');
  await commitFiles(task, { 'login.txt': 'login\n' }, 'feat: add login');
  const push = await run(task, ['push', '-u', 'origin', 'feat/t-1'], { label: 'push -u from task worktree' });

  const bareHasBranch = await run(bare, ['show-ref', '--verify', '--quiet', 'refs/heads/feat/t-1']);
  const bareSha = (await run(bare, ['rev-parse', 'refs/heads/feat/t-1'])).stdout;
  const taskSha = (await run(task, ['rev-parse', 'HEAD'])).stdout;
  await run(main, ['fetch', 'origin'], { label: 'fetch in main clone' });
  const mainSeesRemote = await run(main, ['show-ref', '--verify', '--quiet', 'refs/remotes/origin/feat/t-1']);
  const upstream = await run(task, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], { label: 'upstream of task worktree' });
  const statusB = await run(task, ['status', '--short', '--branch'], { label: 'status -sb in task worktree' });
  const after = await snapshot(main);
  const worktrees = await run(main, ['worktree', 'list'], { label: 'worktree list in main clone' });

  check('1a', 'push from task worktree reaches the bare origin', push.exit === 0 && bareHasBranch.exit === 0 && bareSha === taskSha, { bareSha, taskSha });
  check('1b', 'main clone sees origin/feat/t-1 after fetch', mainSeesRemote.exit === 0);
  check('1c', 'upstream tracking is origin/feat/t-1 in the worktree', upstream.stdout === 'origin/feat/t-1', upstream.stdout);
  check('1d', 'main clone checkout unchanged (HEAD, branch, status)', sameSnapshot(before, after), { before, after });
  observations.scenario1 = { worktrees: worktrees.stdout, statusB: statusB.stdout };
}

// Scenario 2: project folder with two nested clones, each with its own bare origin.
async function scenario2() {
  const base = join(SB, 'c2');
  const project = join(base, 'project');
  const origins = join(base, 'origins');
  await mkdir(project, { recursive: true });
  const services = ['api', 'web'];
  for (const svc of services) {
    await withOrigin(join(origins, `${svc}.git`), join(project, 'repositories', svc), join(origins, `${svc}-seed`));
  }
  const before = {};
  for (const svc of services) before[svc] = await snapshot(join(project, 'repositories', svc));

  const { task, added } = await prepare(project, join(base, 'task'), 'feat/t-2');
  check('2a', 'prepare adds one worktree per nested clone', added.length === 2, added.map((a) => rel(a.path)));

  const per = {};
  for (const svc of services) {
    const wt = join(task, 'repositories', svc);
    const bare = join(origins, `${svc}.git`);
    await commitFiles(wt, { [`${svc}.txt`]: `${svc}\n` }, `feat: add ${svc} endpoint`);
    const push = await run(wt, ['push', '-u', 'origin', 'feat/t-2'], { label: `push -u from ${svc} worktree` });
    const bareHas = await run(bare, ['show-ref', '--verify', '--quiet', 'refs/heads/feat/t-2']);
    const upstream = await run(wt, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
    const clone = join(project, 'repositories', svc);
    await run(clone, ['fetch', 'origin']);
    const seen = await run(clone, ['show-ref', '--verify', '--quiet', 'refs/remotes/origin/feat/t-2']);
    const after = await snapshot(clone);
    per[svc] = { pushExit: push.exit, upstream: upstream.stdout };
    check(`2b-${svc}`, `${svc}: push reaches its bare origin, upstream set, main clone sees it`, push.exit === 0 && bareHas.exit === 0 && upstream.stdout === 'origin/feat/t-2' && seen.exit === 0);
    check(`2c-${svc}`, `${svc}: main clone checkout unchanged`, sameSnapshot(before[svc], after));
  }
  observations.scenario2 = per;
}

// Scenario 3: gh resolves the repository from inside a worktree.
async function scenario3() {
  const base = join(SB, 'c3');
  const repo = join(base, 'clone');
  await initRepo(repo);
  await run(repo, ['remote', 'add', 'origin', `https://github.com/${GH_REPO_SLUG}.git`]);
  const { task } = await prepare(repo, join(base, 'task'), 'feat/t-3');

  const gitFile = await readFile(join(task, '.git'), 'utf8');
  const gitDir = await run(task, ['rev-parse', '--git-dir', '--git-common-dir']);
  const remote = await run(task, ['remote', '-v']);
  const view = await run(task, ['repo', 'view', '--json', 'nameWithOwner'], { cmd: 'gh', label: 'gh repo view (inside worktree)' });
  const prs = await run(task, ['pr', 'list', '--limit', '3', '--json', 'number,title'], { cmd: 'gh', label: 'gh pr list (inside worktree)' });
  const plain = join(base, 'plain');
  await mkdir(plain, { recursive: true });
  const control = await run(plain, ['repo', 'view', '--json', 'nameWithOwner'], { cmd: 'gh', label: 'gh repo view (control, non-git folder)' });

  let slug = null;
  try {
    slug = JSON.parse(view.stdout).nameWithOwner;
  } catch {
    slug = null;
  }
  let prList = null;
  try {
    prList = JSON.parse(prs.stdout);
  } catch {
    prList = null;
  }
  check('3a', 'gh repo view inside the worktree resolves the repository', view.exit === 0 && slug === GH_REPO_SLUG, slug);
  check('3b', 'gh pr list inside the worktree returns a list', prs.exit === 0 && Array.isArray(prList) && prList.length <= 3, prList);
  check('3c', 'control: gh outside a git folder does not resolve a repository', control.exit !== 0, control.stderr);
  observations.scenario3 = { gitFile: gitFile.trim(), gitDir: gitDir.stdout, remote: remote.stdout };
}

// Layout of scenario 3 of the layout spike: root repo with gitignored nested clones.
async function layoutWithDirtyInner(name) {
  const base = join(SB, 'c4', name);
  const root = join(base, 'root');
  await initRepo(root, { '.gitignore': 'repositories/\n', 'README.md': '# root\n' });
  for (const svc of ['api', 'web']) {
    await initRepo(join(root, 'repositories', svc), { 'README.md': `# ${svc}\n` });
  }
  const { task } = await prepare(root, join(base, 'task'), 'feat/t-4');
  const inner = join(task, 'repositories', 'api');
  await writeFile(join(inner, 'README.md'), '# api edited\n');
  await writeFile(join(inner, 'dirty.txt'), 'uncommitted work\n');
  return {
    root,
    task,
    inner,
    web: join(task, 'repositories', 'web'),
    apiClone: join(root, 'repositories', 'api'),
    webClone: join(root, 'repositories', 'web'),
  };
}

async function inspect(s) {
  const lists = {};
  for (const [key, dir] of [['rootClone', s.root], ['apiClone', s.apiClone], ['webClone', s.webClone]]) {
    lists[key] = (await run(dir, ['worktree', 'list'], { label: `worktree list (${key})` })).stdout;
  }
  return {
    ...lists,
    taskExists: await exists(s.task),
    innerExists: await exists(s.inner),
    dirtyFileSurvived: await exists(join(s.inner, 'dirty.txt')),
  };
}

async function pruneAll(s) {
  for (const dir of [s.root, s.apiClone, s.webClone]) await run(dir, ['worktree', 'prune'], { label: `worktree prune in ${rel(dir)}` });
}

// Scenario 4: removing nested worktrees with uncommitted changes.
async function scenario4() {
  const a = await layoutWithDirtyInner('a');
  const innerRemove = await run(a.apiClone, ['worktree', 'remove', a.inner], { label: '(a) remove inner without force' });
  const webRemove = await run(a.webClone, ['worktree', 'remove', a.web], { label: '(a) remove web without force' });
  const rootRemoveA = await run(a.root, ['worktree', 'remove', a.task], { label: '(a) remove root without force' });
  const afterA = await inspect(a);
  await pruneAll(a);
  const prunedA = await inspect(a);
  observations.scenario4a = { innerRemove, webRemove, rootRemove: rootRemoveA, afterRemoval: afterA, afterPrune: prunedA };
  check('4a', 'inner worktree with uncommitted changes is refused without force', innerRemove.exit !== 0 && /contains modified or untracked/.test(innerRemove.stderr), innerRemove.stderr);

  const b = await layoutWithDirtyInner('b');
  const rootRemoveB = await run(b.root, ['worktree', 'remove', b.task], { label: '(b) remove root without force, inner still dirty' });
  const afterB = await inspect(b);
  await pruneAll(b);
  const prunedB = await inspect(b);
  observations.scenario4b = { rootRemove: rootRemoveB, afterRemoval: afterB, afterPrune: prunedB };

  const c = await layoutWithDirtyInner('c');
  const rootRemoveC = await run(c.root, ['worktree', 'remove', '--force', c.task], { label: '(c) remove root with --force, inner still dirty' });
  const afterC = await inspect(c);
  await pruneAll(c);
  const prunedC = await inspect(c);
  observations.scenario4c = { rootRemove: rootRemoveC, afterRemoval: afterC, afterPrune: prunedC };

  const d = await layoutWithDirtyInner('d');
  const released = await release(d.task);
  const afterD = await inspect(d);
  await pruneAll(d);
  const prunedD = await inspect(d);
  observations.scenario4d = { releaseReturned: released, afterRelease: afterD, afterPrune: prunedD };
  check('4b', 'release() reports the dirty inner worktree as failed', released.failed.length === 1 && released.taskDirRemoved === false, released.failed.map((f) => f.path));
  check('4c', 'observed: release() deletes the dirty inner files although it reports the inner as failed', prunedD.dirtyFileSurvived === false, prunedD.dirtyFileSurvived);

  const e = await layoutWithDirtyInner('e');
  const safeDirty = await releaseSafely([
    { clone: e.apiClone, folder: e.inner },
    { clone: e.webClone, folder: e.web },
    { clone: e.root, folder: e.task },
  ]);
  const afterE = await inspect(e);
  observations.scenario4e = { releaseSafely: safeDirty, afterStop: afterE };
  check('4d', 'safe order stops at the dirty inner and keeps the root and its files', safeDirty.stoppedAt === e.inner && afterE.taskExists === true && afterE.dirtyFileSurvived === true, safeDirty.stoppedAt);

  const f = await layoutWithDirtyInner('f');
  await rm(join(f.inner, 'dirty.txt'));
  await run(f.inner, ['checkout', '--', 'README.md'], { label: 'clean the dirty inner (discard edit)' });
  const safeClean = await releaseSafely([
    { clone: f.apiClone, folder: f.inner },
    { clone: f.webClone, folder: f.web },
    { clone: f.root, folder: f.task },
  ]);
  const afterF = await inspect(f);
  observations.scenario4f = { releaseSafely: safeClean, afterRelease: afterF };
  check('4e', 'safe order removes a clean layout completely', safeClean.stoppedAt === null && afterF.taskExists === false);
}

// Releases children first without force, stops at the first refusal and never touches the parent.
async function releaseSafely(steps) {
  const removed = [];
  for (const { clone, folder } of steps) {
    const result = await run(clone, ['worktree', 'remove', folder], { label: `safe release: remove ${rel(folder)}` });
    if (result.exit !== 0) {
      for (const { clone: c } of steps) await run(c, ['worktree', 'prune'], { label: `worktree prune in ${rel(c)}` });
      return { removed, stoppedAt: folder, message: result.stderr };
    }
    removed.push(folder);
  }
  for (const { clone } of steps) await run(clone, ['worktree', 'prune'], { label: `worktree prune in ${rel(clone)}` });
  return { removed, stoppedAt: null, message: null };
}

// Scenario 5: a task branch merged and deleted on the remote.
async function scenario5() {
  const base = join(SB, 'c5');
  const bare = join(base, 'origin', 'app.git');
  const main = join(base, 'app');
  await withOrigin(bare, main, join(base, 'seed-app'));
  const reviewer = join(base, 'reviewer');
  await run(base, ['clone', '-q', bare, reviewer], { label: 'reviewer clone (merges happen on the remote side)' });

  const { task } = await prepare(main, join(base, 'tasks', 't-5'), 'feat/t-5');
  await commitFiles(task, { 'feature.txt': 'feature\n' }, 'feat: add feature');
  await run(task, ['push', '-u', 'origin', 'feat/t-5']);

  await run(reviewer, ['fetch', 'origin']);
  await run(reviewer, ['merge', '--no-ff', '-q', '-m', "Merge branch 'feat/t-5'", 'origin/feat/t-5'], { label: 'merge feat/t-5 into main on the remote' });
  await run(reviewer, ['push', '-q', 'origin', 'main']);
  await run(bare, ['branch', '-D', 'feat/t-5'], { label: 'delete feat/t-5 on the remote (delete-branch-on-merge)' });

  const fetch = await run(main, ['fetch', '--prune', 'origin'], { label: 'fetch --prune in main clone' });
  const remoteGone = await run(main, ['show-ref', '--verify', '--quiet', 'refs/remotes/origin/feat/t-5']);
  const track = await run(main, ['for-each-ref', '--format=%(refname:short) %(upstream:short) %(upstream:track)', 'refs/heads/feat/t-5']);
  const ancestor = await run(main, ['merge-base', '--is-ancestor', 'feat/t-5', 'origin/main'], { label: 'merged check: is-ancestor' });
  const merged = await run(main, ['branch', '--merged', 'origin/main'], { label: 'merged check: branch --merged' });

  const dirtyPath = join(task, 'scratch.txt');
  await writeFile(dirtyPath, 'not committed\n');
  const dirtyRelease = await release(task);
  observations.scenario5 = { releaseWhileDirty: dirtyRelease };
  await rm(dirtyPath);
  const branchDeleteWhileCheckedOut = await run(main, ['branch', '-D', 'feat/t-5'], { label: 'branch -D while worktree exists' });

  const cleanRelease = await release(task);
  const branchSafe = await run(main, ['branch', '-d', 'feat/t-5'], { label: 'branch -d after release (safe delete)' });
  const branchForce = await run(main, ['branch', '-D', 'feat/t-5'], { label: 'branch -D after verified merge' });

  const squashTask = join(base, 'tasks', 't-5b');
  const { task: task5b } = await prepare(main, squashTask, 'feat/t-5b');
  await commitFiles(task5b, { 'squash.txt': 'squash\n' }, 'feat: add squashed feature');
  await run(task5b, ['push', '-u', 'origin', 'feat/t-5b']);
  await run(reviewer, ['fetch', 'origin']);
  await run(reviewer, ['merge', '--squash', '-q', 'origin/feat/t-5b'], { label: 'squash-merge feat/t-5b on the remote side' });
  await run(reviewer, ['commit', '-q', '-m', 'feat: add squashed feature']);
  await run(reviewer, ['push', '-q', 'origin', 'main']);
  await run(bare, ['branch', '-D', 'feat/t-5b']);
  await run(main, ['fetch', '--prune', 'origin']);
  const squashAncestor = await run(main, ['merge-base', '--is-ancestor', 'feat/t-5b', 'origin/main'], { label: 'squash: is-ancestor' });
  const squashCherry = await run(main, ['cherry', 'origin/main', 'feat/t-5b'], { label: 'squash: git cherry' });
  const squashTrack = await run(main, ['for-each-ref', '--format=%(refname:short) %(upstream:track)', 'refs/heads/feat/t-5b']);

  observations.scenario5 = {
    ...observations.scenario5,
    fetchPrune: fetch,
    remoteRefAfterPrune: remoteGone.exit,
    localTracking: track.stdout,
    isAncestorExit: ancestor.exit,
    branchMerged: merged.stdout,
    branchDeleteWhileCheckedOut,
    cleanRelease,
    branchSafeDelete: branchSafe,
    branchForceDelete: branchForce,
    squash: { isAncestorExit: squashAncestor.exit, cherry: squashCherry.stdout, track: squashTrack.stdout },
  };
  check('5a', 'fetch --prune drops origin/feat/t-5 and the local branch shows [gone]', remoteGone.exit !== 0 && track.stdout.includes('[gone]'), track.stdout);
  check('5b', 'merged detected with is-ancestor against origin/main', ancestor.exit === 0);
  check('5c', 'release refuses a dirty merged task and keeps the folder', dirtyRelease.taskDirRemoved === false && dirtyRelease.failed.length === 1);
  check('5d', 'release removes the clean merged task worktree', cleanRelease.taskDirRemoved === true);
  check('5e', 'squash-merged branch is not an ancestor, but git cherry marks it applied', squashAncestor.exit !== 0 && squashCherry.stdout.startsWith('-'), squashCherry.stdout);
}

async function main() {
  await rm(SB, { recursive: true, force: true });
  await mkdir(SB, { recursive: true });
  const versions = {
    git: (await sh('git', ['--version'], SB)).stdout,
    gh: (await sh('gh', ['--version'], SB)).stdout.split('\n')[0],
    node: process.version,
    ghRepoEnvWasSet: Boolean(process.env.GH_REPO),
  };
  await scenario1();
  await scenario2();
  await scenario3();
  await scenario4();
  await scenario5();

  const allPassed = checks.every((c) => c.pass);
  const results = { generatedAt: new Date().toISOString(), versions, allPassed, checks, observations, log };
  await writeFile(join(HERE, 'results.json'), `${JSON.stringify(results, null, 2)}\n`);
  console.log(allPassed ? 'All checks passed.' : 'Some checks failed; see results.json.');
  process.exit(allPassed ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
