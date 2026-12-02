# Spike: task worktrees with remotes, nested clones, gh and release

This spike checks what happens to task worktrees once they meet a remote: pushing from a worktree, nested clones with their own origins, `gh` run from inside a worktree, removing a root worktree that holds a dirty nested worktree, and releasing a task whose branch was merged and deleted on the remote.

Measured with git 2.54.0 (Apple Git-157), gh 2.106.0 and Node v24.22.3 on macOS (Darwin 27.2.0). Every repository is a throwaway repository under `sandbox/`. The only remotes are local bare repositories, plus one read-only `gh` call against `douglasjunior/agent-remote-control` (check 3). Nothing was pushed to GitHub and nothing was created, commented or modified there.

The spike imports `prepare` and `release` from `../worktree-layout/assemble.mjs` and does not change that file.

## How to run

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.3/bin:$PATH"
cd spikes/worktree-remotes
node run.mjs
```

`run.mjs` wipes and rebuilds `sandbox/`, runs the checks, prints one `PASS`/`FAIL` line per check, and writes `results.json` (checks, observations, versions and every git and gh command with its exit code, stdout and stderr). It exits 0 and prints `All checks passed.` when every check holds. Check 4c is an observation that records a data-loss behavior; it passes when the behavior is reproduced.

Environment set by the script: `GIT_CEILING_DIRECTORIES` points at `sandbox/`, so the sandbox never resolves to this product repository; the git author is a generic `Spike` identity; `GH_REPO` is unset so gh can only resolve the repository from the worktree. The global git configuration of the machine still applies.

## Results

All 25 checks pass (`results.json`, `allPassed: true`). The table at the end lists the checks.

### 1. Push from a task worktree to a local bare origin

`prepare(main, tasks/t-1, 'feat/t-1')` on a clone whose `origin` is a bare repository, a commit in the worktree, then `git push -u origin feat/t-1` run from the worktree:

```
$ git push -u origin feat/t-1          (cwd: task worktree)
branch 'feat/t-1' set up to track 'origin/feat/t-1'.
 * [new branch]      feat/t-1 -> feat/t-1
$ git rev-parse --abbrev-ref --symbolic-full-name @{u}      (cwd: task worktree)
origin/feat/t-1
$ git status --short --branch          (cwd: task worktree)
## feat/t-1...origin/feat/t-1
$ git fetch origin                      (cwd: main clone)
$ git worktree list                     (cwd: main clone)
.../sandbox/c1/app                 846ffba [main]
.../sandbox/c1/tasks/t-1           d3d19e3 [feat/t-1]
```

The bare repository holds `refs/heads/feat/t-1` at the worktree's `HEAD`, the main clone sees `refs/remotes/origin/feat/t-1` after its fetch, and the main clone's `HEAD`, branch and `git status --porcelain` are the same before and after.

### 2. Two nested clones, each with its own bare origin

Plain project folder `project/` with `repositories/api` and `repositories/web`, each cloned from its own bare origin outside the project. `prepare` creates one worktree per clone on `feat/t-2`. A commit and `git push -u origin feat/t-2` run from each nested worktree:

```
push -u from api worktree  (cwd: task/repositories/api)
branch 'feat/t-2' set up to track 'origin/feat/t-2'.
 * [new branch]      feat/t-2 -> feat/t-2
push -u from web worktree  (cwd: task/repositories/web)
branch 'feat/t-2' set up to track 'origin/feat/t-2'.
 * [new branch]      feat/t-2 -> feat/t-2
```

For both services the bare origin has the branch, the worktree's upstream is `origin/feat/t-2`, the main clone sees the remote branch after fetch, and the main clone checkout is unchanged. `prepare` returned two entries.

### 3. gh from inside a worktree

The clone's `origin` is `https://github.com/douglasjunior/agent-remote-control.git` (set with `git remote add`, no clone and no push). A worktree was created with `prepare`. The worktree's `.git` is a file: `gitdir: .../sandbox/c3/clone/.git/worktrees/task`.

```
$ gh repo view --json nameWithOwner            (cwd: worktree)
{"nameWithOwner":"douglasjunior/agent-remote-control"}
$ gh pr list --limit 3 --json number,title     (cwd: worktree)
[]
$ gh repo view --json nameWithOwner            (cwd: plain folder, control)
ERR: failed to run git: fatal: not a git repository (or any of the parent directories): .git
```

gh resolves the repository from the worktree's remote. The control shows that the answer comes from the git repository and not from a default. The PR list is empty at the time of the run (no open pull requests), and `gh pr create` was not run.

### 4. Removing a root worktree that holds a dirty nested worktree

Layout of the layout spike's scenario 3: a root repository whose `.gitignore` lists `repositories/`, with nested clones `repositories/api` and `repositories/web`. `prepare` produces a root worktree at `task/` and nested worktrees at `task/repositories/api` and `task/repositories/web`, all on `feat/t-4`. The inner `api` worktree gets a modified tracked file and an untracked `dirty.txt` ("uncommitted work").

Each variant starts from a fresh layout.

**(a) Inner first, without force, then root without force**

```
$ git worktree remove <task>/repositories/api     (cwd: api clone)
fatal: '<task>/repositories/api' contains modified or untracked files, use --force to delete it
$ git worktree remove <task>/repositories/web     (cwd: web clone)    exit 0
$ git worktree remove <task>                      (cwd: root)         exit 0
```

After the root removal, `dirty.txt` is gone with the folder. Nested clone listings before pruning:

```
apiClone: .../root/repositories/api    15f99ec [main]
          .../task/repositories/api    15f99ec [feat/t-4] prunable
webClone: .../root/repositories/web    dbc01d7 [main]
```

`git worktree prune` in each clone removes the `prunable` entry and leaves the `[main]` checkouts intact.

**(b) Root without force while the inner is dirty**

`git worktree remove <task>` from the root exits 0. `dirty.txt` is deleted. Before pruning, the api and web clones list the nested worktrees as `prunable`. After `git worktree prune` in the root, api and web the lists show only the `[main]` entries.

**(c) Root with --force**

Same results as (b), with the force flag: `git worktree remove --force <task>` exits 0, the dirty file is deleted, the nested admin entries in the api and web clones are `prunable`, and `git worktree prune` fixes them.

**(d) `release()` from `assemble.mjs`**

```
release(task) ->
  removed: [ .../task/repositories/web, .../task ]
  failed:  [ { path: .../task/repositories/api,
               message: "fatal: '.../task/repositories/api' contains modified or untracked files, use --force to delete it" } ]
  taskDirRemoved: false
```

Despite `failed` listing the inner worktree and `taskDirRemoved: false`, the root worktree was removed (git deleted its folder, including the dirty nested files). `dirty.txt` does not survive, and the api clone keeps a `prunable` entry until `prune` runs. **This is a data-loss bug in `release()`:** after a child refusal it still removes the parent.

**Safe order (checked in (e) and (f))**

`releaseSafely` in `run.mjs` removes worktrees children first, each without force, and stops at the first refusal without touching the parent.

```
(e) dirty inner:
    git worktree remove <task>/repositories/api   (cwd: api clone)
    fatal: '<task>/repositories/api' contains modified or untracked files, use --force to delete it
    -> stop. Root and task still on disk; dirty.txt survives; worktree lists unchanged.
(f) clean inner (dirty file removed, README edit reverted):
    git worktree remove <task>/repositories/api   exit 0
    git worktree remove <task>/repositories/web   exit 0
    git worktree remove <task>                    exit 0
    -> task folder gone; each clone lists only its [main] checkout after prune.
```

Check 4d asserts (e) and check 4e asserts (f).

### 5. Task branch merged and deleted on the remote

Sequence on the bare remote, simulated from a reviewer clone: merge `feat/t-5` into `main` with `--no-ff`, push `main`, delete `feat/t-5` on the bare (the same effect as GitHub's delete-branch-on-merge). In the main clone:

```
$ git fetch --prune origin
 - [deleted]         (none)     -> origin/feat/t-5
   2714071..8433ca0  main       -> origin/main
$ git for-each-ref --format='%(refname:short) %(upstream:short) %(upstream:track)' refs/heads/feat/t-5
feat/t-5 origin/feat/t-5 [gone]
$ git merge-base --is-ancestor feat/t-5 origin/main        exit 0   (merged)
$ git branch --merged origin/main
+ feat/t-5
* main
```

Release and branch deletion:

```
dirty task (scratch.txt uncommitted):  release(task) -> failed, taskDirRemoved: false (folder kept)
$ git branch -D feat/t-5          (while worktree exists)
error: cannot delete branch 'feat/t-5' used by worktree at '.../tasks/t-5'
release(task)                      -> removed, taskDirRemoved: true
$ git branch -d feat/t-5           (after release)
error: the branch 'feat/t-5' is not fully merged
$ git branch -D feat/t-5           (after the is-ancestor check above)
Deleted branch feat/t-5 (was 4061091).
```

`git branch -d` compares against `HEAD` (the main clone's local `main`, which is behind `origin/main`), so it refuses a branch that is merged only on the remote. The safe delete therefore requires the explicit `is-ancestor` check against `origin/main`, followed by `-D`.

**Squash merges.** When the remote merge is a squash, `feat/t-5b` is not an ancestor of `origin/main` (exit 1) and its upstream shows `[gone]`. `git cherry` finds the patch in `origin/main`:

```
$ git cherry origin/main feat/t-5b
- 07a92436675d7693c16be45627d62110946a8045
```

A `-` line means the patch is already applied upstream, so the branch counts as merged.

### Check table

| id | check | result |
|---|---|---|
| 1a | push from task worktree reaches the bare origin | PASS |
| 1b | main clone sees `origin/feat/t-1` after fetch | PASS |
| 1c | upstream is `origin/feat/t-1` in the worktree | PASS |
| 1d | main clone checkout unchanged | PASS |
| 2a | prepare adds one worktree per nested clone | PASS |
| 2b-api / 2b-web | push, upstream and main clone fetch per service | PASS |
| 2c-api / 2c-web | main clone checkout unchanged per service | PASS |
| 3a | gh repo view inside the worktree resolves the repository | PASS |
| 3b | gh pr list inside the worktree returns a list | PASS |
| 3c | control: gh outside a git folder does not resolve | PASS |
| 4a | inner dirty worktree refused without force | PASS |
| 4b | release() reports the dirty inner as failed | PASS |
| 4c | observed: release() deletes the dirty inner files | PASS (observed) |
| 4d | safe order stops at the dirty inner | PASS |
| 4e | safe order removes a clean layout | PASS |
| 5a | fetch --prune drops the remote branch, local shows `[gone]` | PASS |
| 5b | merged detected with is-ancestor against origin/main | PASS |
| 5c | release refuses a dirty merged task | PASS |
| 5d | release removes a clean merged task | PASS |
| 5e | squash-merged branch: is-ancestor fails, git cherry marks it applied | PASS |

## Recommendations

1. **Fix `release()` before using nested worktrees.** After a child refusal the function must stop, leave the parent worktree in place and report the failure. The current implementation removes the root even when a nested worktree failed, which deletes uncommitted work in ignored nested folders (4b, 4c). Use the order of `releaseSafely` in `run.mjs`.
2. **Release order.** Children first, deepest first, each with `git worktree remove` run from its own clone and never with `--force`. Stop at the first refusal. Remove the root only when every child is gone. Then run `git worktree prune` in the root clone and in every nested clone touched.
3. **Check for dirty nested worktrees before removing a parent.** `git status --porcelain` on the root does not list an ignored nested folder, so the root looks clean while the nested worktree holds changes. Run `git -C <nested> status --porcelain` for every nested worktree (or use `git worktree remove` on it first, which refuses).
4. **Prune after every removal.** Dangling admin entries remain in each nested clone's `.git/worktrees` and show as `prunable` until `git worktree prune` runs (4a to 4c). Prune all clones that held a worktree of the task.
5. **Release does not delete branches, but the merged check must use the remote.** After `git fetch --prune origin`, a branch merged and deleted upstream shows `[gone]`. Confirm the merge with `git merge-base --is-ancestor <branch> origin/<default>`; for squash merges use `git cherry origin/<default> <branch>` and treat only `-` lines as merged. Delete the local branch with `git branch -D` only after one of these checks passes, because `git branch -d` compares with the main clone's `HEAD`, which lags `origin/main`.
6. **Push from a worktree works without special handling.** `git push -u origin <branch>` from the worktree sets the upstream and the branch appears on the remote. The main clone's checkout is not affected (1d, 2c).
7. **gh works from a worktree.** The `.git` file of a worktree is enough for gh to resolve the repository (3a, 3b), provided the worktree's `origin` points to the GitHub repository. Nested clones each resolve their own remote.

## Not covered

- Remotes are local bare repositories. Real GitHub changes fetch timing and push authentication, not the worktree mechanics.
- The read-only gh calls ran against the live repository, so the PR list result depends on the repository state when the spike runs (it was empty).
- The squash case uses `git merge --squash` on the remote side. It does not cover GitHub's own squash commit format.
- Concurrent removals and locking were not tested again (the layout spike covers prepare concurrency).
- Only the root-with-ignored-nested layout was tested. A nested worktree that is not ignored by the root would show as untracked in the root status and was not measured here.
