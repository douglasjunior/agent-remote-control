import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cp, lstat, mkdir, readdir, rm, stat, symlink } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

const execFileAsync = promisify(execFile);
const DEFAULT_COPY_IGNORED = ['.env', '.env.local'];

export async function git(args, cwd) {
  try {
    const { stdout } = await execFileAsync('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 });
    return stdout.trim();
  } catch (error) {
    const stderr = String(error.stderr ?? '').trim();
    const wrapped = new Error(stderr || error.message);
    wrapped.stderr = stderr;
    throw wrapped;
  }
}

const locks = new Map();

export function exclusive(key, task) {
  const previous = locks.get(key) ?? Promise.resolve();
  const current = previous.then(task);
  locks.set(
    key,
    current.catch(() => {}),
  );
  return current;
}

const withClone = (clone, serialize, task) => (serialize ? exclusive(resolve(clone), task) : task());

const exists = (path) => lstat(path).then(
  () => true,
  () => false,
);
const isFile = (path) => stat(path).then(
  (info) => info.isFile(),
  () => false,
);

const depthOf = (rel) => (rel === '.' ? 0 : rel.split('/').length);
const shallowFirst = (a, b) => depthOf(a) - depthOf(b) || a.localeCompare(b);

export async function discoverRepos(projectDir) {
  const found = [];
  const walk = async (dir, rel) => {
    if (await exists(join(dir, '.git'))) found.push(rel);
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === '.git' || entry.name === 'node_modules') continue;
      await walk(join(dir, entry.name), rel === '.' ? entry.name : `${rel}/${entry.name}`);
    }
  };
  await walk(resolve(projectDir), '.');
  return found.sort(shallowFirst);
}

async function refExists(clone, branch) {
  return git(['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], clone).then(
    () => true,
    () => false,
  );
}

async function addWorktree(clone, wt, branch, base) {
  const current = await git(['symbolic-ref', '--short', 'HEAD'], clone);
  if (current === branch) {
    throw new Error(`branch "${branch}" is checked out in the main clone ${clone}; a task needs its own branch`);
  }
  if (await refExists(clone, branch)) {
    await git(['worktree', 'add', wt, branch], clone);
    return false;
  }
  await git(['worktree', 'add', '-b', branch, wt, base ?? current], clone);
  return true;
}

async function copyIgnoredFiles(clone, wt, names) {
  for (const name of names) {
    const source = join(clone, name);
    if (!(await exists(source))) continue;
    const ignored = await git(['check-ignore', '-q', '--', name], clone).then(
      () => true,
      () => false,
    );
    if (ignored) await cp(source, join(wt, name), { recursive: true });
  }
}

async function addRepo(clone, wt, branch, base, copyIgnored, steps) {
  if (await isFile(join(wt, '.git'))) return;
  await mkdir(dirname(wt), { recursive: true });
  const branchCreated = await addWorktree(clone, wt, branch, base);
  steps.push({ clone, wt, branch, branchCreated });
  await copyIgnoredFiles(clone, wt, copyIgnored);
}

async function linkProjectFiles(project, task, repoRels, mode) {
  for (const entry of await readdir(project)) {
    if (entry === '.git' || repoRels.some((rel) => rel === entry || rel.startsWith(`${entry}/`))) continue;
    const target = join(task, entry);
    if (await exists(target)) continue;
    const source = join(project, entry);
    if (mode === 'copy') await cp(source, target, { recursive: true });
    else await symlink(source, target);
  }
}

async function rollback(steps, serialize) {
  for (const step of [...steps].reverse()) {
    await withClone(step.clone, serialize, async () => {
      await git(['worktree', 'remove', '--force', step.wt], step.clone).catch(() => {});
      await rm(step.wt, { recursive: true, force: true });
      if (step.branchCreated) await git(['branch', '-D', step.branch], step.clone).catch(() => {});
    });
  }
}

export async function prepare(projectDir, taskDir, branch, base = null, options = {}) {
  const { repos, copyIgnored = DEFAULT_COPY_IGNORED, projectFiles = 'none', serialize = true } = options;
  const project = resolve(projectDir);
  const task = resolve(taskDir);
  const allRepos = await discoverRepos(project);
  const selected = [...(repos ?? allRepos)].sort(shallowFirst);
  const unknown = selected.filter((rel) => !allRepos.includes(rel));
  if (unknown.length > 0) throw new Error(`not a repository of the project: ${unknown.join(', ')}`);

  const taskExisted = await exists(task);
  await mkdir(task, { recursive: true });
  const steps = [];
  try {
    for (const rel of selected) {
      const clone = join(project, rel);
      const wt = join(task, rel);
      await withClone(clone, serialize, () => addRepo(clone, wt, branch, base, copyIgnored, steps));
    }
    if (projectFiles !== 'none' && !allRepos.includes('.')) {
      await linkProjectFiles(project, task, allRepos, projectFiles);
    }
  } catch (error) {
    await rollback(steps, serialize);
    if (!taskExisted) await rm(task, { recursive: true, force: true });
    throw error;
  }
  return { task, added: steps.map((step) => ({ path: step.wt, branch, branchCreated: step.branchCreated })) };
}

async function findWorktreeFolders(dir, found = []) {
  if (await isFile(join(dir, '.git'))) found.push(dir);
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name !== '.git' && entry.name !== 'node_modules') {
      await findWorktreeFolders(join(dir, entry.name), found);
    }
  }
  return found;
}

const deepestFirst = (a, b) => b.split(sep).length - a.split(sep).length;

export async function release(taskDir, options = {}) {
  const force = options.force ?? false;
  const task = resolve(taskDir);
  const removed = [];
  const failed = [];
  const clones = new Set();
  for (const folder of (await findWorktreeFolders(task)).sort(deepestFirst)) {
    let clone;
    try {
      clone = dirname(await git(['rev-parse', '--path-format=absolute', '--git-common-dir'], folder));
    } catch (error) {
      failed.push({ path: folder, message: error.stderr || error.message });
      continue;
    }
    clones.add(clone);
    try {
      await exclusive(clone, () => git(['worktree', 'remove', ...(force ? ['--force'] : []), folder], clone));
      removed.push(folder);
    } catch (error) {
      failed.push({ path: folder, message: error.stderr || error.message });
    }
  }
  for (const clone of clones) {
    await exclusive(clone, () => git(['worktree', 'prune'], clone));
  }
  if (failed.length > 0) return { removed, failed, taskDirRemoved: false };
  await rm(task, { recursive: true, force: true });
  return { removed, failed, taskDirRemoved: true };
}

export async function pruneProject(projectDir) {
  const project = resolve(projectDir);
  for (const rel of await discoverRepos(project)) {
    const clone = join(project, rel);
    await exclusive(clone, () => git(['worktree', 'prune'], clone));
  }
}
