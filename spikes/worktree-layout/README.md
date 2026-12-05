# Spike: task folders as git worktrees

This spike checks how a task folder can be assembled from the clones of a project, so that every task gets its own branch and its own folder while the clones in `WORKSPACE_DIR` stay on their default branch.

Measured with git 2.54.0 on macOS (Darwin 27.2.0), Node v24.22.3. Every repository is a local throwaway repository under `sandbox/`; no remote is touched.

## How to run

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.3/bin:$PATH"
cd spikes/worktree-layout
node run.mjs
```

`run.mjs` wipes and rebuilds `sandbox/`, runs the ten scenarios, prints each check, and writes `results.json` (checks, git messages, metrics). The process exits 0 and prints `All checks passed.` when every check holds.

Files:

- `assemble.mjs`: `prepare(projectDir, taskDir, branch, base, options)`, `release(taskDir, { force })`, `pruneProject(projectDir)`, `discoverRepos(projectDir)`, `exclusive(key, task)`, and a `git()` helper. Options of `prepare`: `repos` (lazy subset of repo paths), `copyIgnored` (default `['.env', '.env.local']`), `projectFiles` (`'none'` default, `'copy'` or `'symlink'`), `serialize` (default `true`, per-clone in-process lock).
- `run.mjs`: builds the sandbox and runs scenarios 1 to 10.
- `results.json`: machine-readable output of the last run.

## How the layout is built

1. `discoverRepos` walks the project folder (skipping `.git` and `node_modules`) and returns every directory that holds a `.git`, including gitignored nested clones. The project root is `'.'` when it is a repository.
2. `prepare` creates the task folder and, for each selected repo, shallowest first, runs `git worktree add` from the clone at the same relative path inside the task folder. A repo whose task path already holds a worktree is skipped (idempotent).
3. Branch rule: if `refs/heads/<branch>` exists, the worktree reuses it; otherwise `worktree add -b <branch> <path> <base ?? current HEAD of the clone>`.
4. `.env`-style files that are ignored in the clone are copied into the worktree.
5. A failure part-way rolls back the worktrees and branches created by that call, and removes the task folder if the call created it.
6. `release` finds every worktree folder under the task folder (deepest first, by its `.git` file), runs `git worktree remove` on it from its clone (with `--force` only when asked), runs `git worktree prune` on the clones touched, and removes the task folder only when every removal succeeded. Branches are never deleted.

## Results by scenario

### 1. Project root is one git repo

`git -C <task> rev-parse --show-toplevel` equals the task folder; `git branch --show-current` is `feat/t-3-login`. `release` removes the folder. All checks pass.

### 2. Plain folder with two nested clones; root-level non-git files

The task folder gets `repositories/api` and `repositories/web` as worktrees on the task branch (`git branch --show-current` reports the branch in both).

What an agent sees at the task root, per `projectFiles` mode:

| mode | task root entries | agent edit to `README.md` |
|---|---|---|
| `none` | `repositories/` | n/a, file absent |
| `copy` | `README.md`, `docs/`, `repositories/` (copies) | stays in the task copy; the project file is unchanged |
| `symlink` | `README.md -> <project>/README.md`, `docs -> <project>/docs`, `repositories/` | writes go straight into the project file (shared state) |

`git -C <task> rev-parse --show-toplevel` at the task root prints `fatal: not a git repository (or any of the parent directories): .git` when git discovery is bounded (see the note in scenario 2 under "Findings").

`release` in `symlink` mode leaves the project files intact: removing the task folder unlinks the links and does not follow them.

### 3. Root repo with gitignored nested clones

Root `.gitignore` lists `repositories/`. The task folder is a worktree of the root repo, and `repositories/api` and `repositories/web` are nested worktrees on the same branch.

- `git -C <task> status --porcelain` is empty.
- `git check-ignore -v repositories/api` prints `.gitignore:1:repositories/	repositories/api`.
- Each nested worktree reports `feat/t-3-login` and an empty status.

Negative case (the root `.gitignore` does not list `repositories/`): `git status --porcelain` in the root worktree prints `?? repositories/`. The ignore rule is required for the layout to stay clean.

### 4. Lazy per-repo worktrees

`prepare(..., { repos: ['repositories/api'] })` creates only `api`. A later call with `repos: ['repositories/web']` adds `web` on the same branch and returns `added` with one entry. A repeated call for `api` returns `added: []`.

Ways an agent could request the other repos (not built, options only):

- A request such as "add repo `<path>`" handled by the orchestrator, which calls `prepare` with `repos`.
- An MCP tool that lists the project's repos and returns the worktree path of the requested one.
- Preparing every repo upfront: one worktree per repo, no request needed.

### 5. Gitignored `.env`

`.env` copied from the main clone's `api` into the worktree; content identical. `git status --porcelain` in the worktree is empty. Editing the worktree copy does not change the main clone's file. `release` succeeds with the ignored file present and the main clone keeps its `.env`.

### 6. Branch rules

| case | result |
|---|---|
| new branch, base defaults to the clone's current branch | worktree HEAD equals the tip of `main` |
| branch exists (`feat/existing` with one commit), `base = 'main'` passed | reused at its tip; base ignored |
| branch used by another worktree | `prepare` fails; raw git: `fatal: 'feat/new' is already used by worktree at '<task>/a'`; no task folder left behind |
| default branch (`main`) checked out in the main clone | `prepare` refuses before git with `branch "main" is checked out in the main clone <clone>; a task needs its own branch`; raw git: `fatal: 'main' is already used by worktree at '<main clone>'` |
| `git worktree add --detach <path> main` | succeeds (detached HEAD at the default branch tip) |
| multi-repo prepare, `web` branch busy, `api` free | `fatal: 'feat/busy' is already used by worktree at '<task>/busy/repositories/web'`; rollback removes the `api` worktree and deletes the `feat/busy` branch it created in `api`; the task folder is gone |

### 7. Concurrency

| run | errors |
|---|---|
| 10 x `Promise.all` of two `prepare` calls on one clone, different branches, same worktree basename, no lock | 0 |
| same, per-clone lock (`serialize: true`) | 0 |
| 10 x `prepare` racing `git fetch origin` in the main clone (a new commit pushed to the local remote each round), no lock | 0 |
| same, both through the clone lock | 0 |

No `*.lock` file is left in the clone's `.git` afterwards. The sample is small (10 rounds each, the spec's count), so it shows no reproducible lock conflict, not that none can occur.

### 8. Main clone untouched

After all scenarios the HEAD, the current branch and `git status --porcelain` of every main clone (21 clones across the projects) equal their values from before the first scenario. A commit made in a task worktree (`feat: add login`) is visible from the main clone:

- `git branch --list feat/t-8-commit` prints `+ feat/t-8-commit` (the `+` marks a branch checked out in another worktree).
- `git log -1 --format=%s feat/t-8-commit` prints `feat: add login`.
- The main clone is still on `main`.

The branch survives `release`.

### 9. Release, prune and disk

Clean worktree: `release` removes it without `--force` and deregisters it.

Dirty worktree (a modified tracked file and an untracked file), raw `git worktree remove <path>`:

```
fatal: '<task>/dirty' contains modified or untracked files, use --force to delete it
```

`release` without force returns `failed` with the same message and keeps the folder; `release(..., { force: true })` removes it. The branch survives both.

Folder deleted by hand (`rm -rf`), then `git worktree list --porcelain` shows `prunable gitdir file points to non-existent location`. `pruneProject` removes the registration; the branch with its commit (`feat: manual work`) survives.

Disk, a repo with 2000 text files (`du -sk`, KB):

| item | KB |
|---|---|
| worktree checkout (2000 files, each on one 4 KB block) | 8004 |
| worktree admin dir in `.git/worktrees/<name>` | 184 |
| main clone total | 8624 (of which `.git` 624) |
| full clone with `--no-hardlinks` | 8432 (of which `.git` 432) |

The checkout size is the same for a worktree and a clone. The worktree saves the clone's `.git` (objects are shared with the main clone) and costs 184 KB of admin data. The synthetic repo has a small pack, so the saving is small here; real repos with long history save their full `.git` size per task.

### 10. Timing (median of 10 prepare and release runs, ms)

| project | prepare | release |
|---|---|---|
| one repo (root repo) | 32.17 | 25.19 |
| two repos (plain folder, `api` and `web`) | 73.86 | 54.39 |

Going from one to two repos added about 41 ms to prepare and about 29 ms to release.

## Findings

- Git discovery goes up the directory tree. In the first run, `git rev-parse --show-toplevel` in a plain task folder returned the outer product repository, because the sandbox lives inside this repo. The run sets `GIT_CEILING_DIRECTORIES` to the sandbox so the non-git root behaves as it would on a standalone machine. Production has the same risk when `DATA_DIR` or `WORKSPACE_DIR` sits inside a git repository.
- `git worktree remove` refuses untracked and modified files, but ignored files are removed with the folder. The `.env` copy therefore never blocks release.
- `git worktree add` prints `Preparing worktree (checking out '<branch>')` on stderr before a failure. Error handling should keep the `fatal:` line, not the whole stderr.
- Git happily creates a detached worktree of the default branch, so an agent that needs a read-only view of `main` has a safe option.
- `release` removes nested worktrees before the root worktree that contains them (deepest first). Removing the root first with `--force` was not tested.

## Recommendations for the production design

**Folder location.** Put task folders outside `WORKSPACE_DIR` and outside any git repository: `DATA_DIR/tasks/<project>/<task-slug>/`. Inside the workspace, a root repository's walk and status would see them. Inside the product repository (as `data/` is when running from a checkout), a plain task root resolves to the outer repo; either keep `DATA_DIR` outside a repository or do not run git commands at the plain task root.

**Naming.** Use the branch name as the slug with `/` replaced (`feat-t-3-login`) and a `-2` suffix on collision. The concurrency runs used identical folder basenames under different parents without errors, so git does not need unique basenames; unique slugs keep paths readable.

**Root-level non-git files.** Default to `none`: agents see the repos only. `copy` isolates edits, but edits to non-git files are lost on release because nothing commits them. `symlink` (implemented, and writable) shares state with the project folder, so writes leak into it; do not use it for editable tasks. Surface project-level docs as read-only references if agents need them.

**Nested repos.** Prepare the repos the task names (lazy), and let the orchestrator add more on request through `prepare(..., { repos })`. This is idempotent. Prepare everything upfront only for small projects.

**Root repos with nested clones.** Require the root `.gitignore` to list the nested paths; otherwise the root worktree shows `?? repositories/` and agents commit the nested worktrees by mistake. Validate this at project registration (`git check-ignore -q <rel>` per nested repo).

**`.env` and ignored files.** Copy the names in an explicit list (`.env`, `.env.local`) from the clone, only when git reports them ignored. Copies are independent; do not symlink secrets into worktrees.

**Branch rules.**

- Refuse the default branch in `prepare` with a clear error (done here). Offer `--detach` only for read-only inspection.
- Reuse an existing branch at its tip; do not reset it. The `base` is applied only when the branch is created.
- If the branch is used by another task's worktree, fail with the `fatal:` line and point to that task. Two tasks must not share a branch.
- Roll back every step of a failed multi-repo prepare (done here, tested).

**Cleanup.** `release` removes worktrees deepest first, without `--force` by default, and reports the refused ones; the task is kept for the user to decide. Run `git worktree prune` on the clones touched after every release and on startup, to clear folders removed by hand. Never delete branches as part of release.

**Concurrency and locking.** Serialize all worktree and fetch operations per clone (the `exclusive` lock in `assemble.mjs`, or the storage module's `IFileLockPort` for a lock that spans processes). The in-process lock is enough for one server process; a second process or a second server instance needs the file lock. Take the same lock around `git fetch` in the main clone. The runs did not show lock errors, but the locks cost nothing and protect the check-then-create window in the branch rule (`show-ref` followed by `worktree add -b`).

**Timing and disk.** Expect roughly 40 ms per extra repo for prepare and 30 ms for release at this size, plus checkout time for large repositories. A task folder costs one checkout, the same as a clone's working tree, and saves the clone's `.git` size.

## Not covered

- Scenarios run on a local file remote only; a real remote changes only fetch timing.
- The concurrency sample is the spec's 10 rounds; no stress run.
- Removing a root worktree with `--force` before its nested worktrees was not tested.
- Agent behavior (what an agent would actually do with the layout) is described, not observed.
