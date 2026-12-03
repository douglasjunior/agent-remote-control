# One git worktree per task

The agents of a task run in a working tree of their own, so several tasks of one project move at the same time
without sharing files. The [spikes](#spike-results) under `spikes/` checked the git mechanics and the agent CLIs
before the design was written.

## The problem it solves

Agents that share the project folder, `WORKSPACE_DIR/<project>`, which is the clone itself, are guarded by one rule,
`findParallelConflict` in `delegation-validator.service.ts`: only one agent that modifies files works in a folder at
a time, across every conversation. That rule has two effects:

- **The pipeline stalls.** The CEO is told to move tasks in parallel ("refine one while another is developed and a
  third is reviewed"), but QA modifies files, so it would never run beside a developer of the same project, and a
  second conversation on the project would wait for the first.
- **QA and review work around the shared tree.** QA would have to note the branch checked out, switch to the task's
  branch, refuse to switch over uncommitted changes and switch back, and the code reviewer could not run tests,
  builds or linters, because another agent may be working in the folder.

## Reference: how Orca does it

In [Orca](https://github.com/stablyai/orca) every workspace is a `git worktree` with its own branch, created for one
unit of work (a task, a GitHub or Linear issue), and its agents run inside it. The worktree follows the branch, not
the chat. A repository file (`orca.yaml`) holds a setup script run in each new worktree and an archive script run
before removal; listed git-ignored files are copied in. Removing a workspace deletes the folder and keeps a branch
that has unmerged commits. A coordinator that starts workers picks for each one the current worktree or a new one.

## Decision: one worktree per branch

A task already has one branch (the developer names it `<type>/<task id>-<slug>`), and git refuses to check out one
branch in two worktrees, so the worktree follows the branch:

| Work | Branch | Working tree |
|---|---|---|
| A task | The task's branch | The task's worktree, shared by every role that takes the task (developer, reviewer, QA) |
| A prototype of the UX designer | `design/<artifact id>-<slug>-<conversation tag>` | Its own worktree |
| A delegation with no artifact | `arc/<conversation id>` | The conversation's worktree |
| Repository administration (clone, fetch, merge into the default branch) | The default branch | The clone in `WORKSPACE_DIR`, by GIT_OPS only |

- **The clones stay where they are**, on their default branch, and no other agent works in them. A fetch in the clone
  serves every worktree, since they share its `.git`.
- **The rule of one writer per folder applies per working tree.** Developer, reviewer and QA of one task still take
  turns, because an artifact is with one agent at a time. Different tasks of one project run side by side, in one
  conversation or in several.
- **Parallelism stays where it is.** A conversation still runs one agent per role, so worktrees add no agent and no
  token: they let different roles work on different tasks at once. Several developers at once is a separate setting,
  off by default (`PARALLEL_DEVELOPERS`), since every extra agent costs tokens and merge conflicts. With it on, the
  conversation keeps one developer per task, each in the folder of its task, and a delegation on a task that already
  has a developer reaches that agent.
- **Features** keep running at the workspaces root with read access to the clones; the roles that take features
  plan, and the ones that change files work on tasks.

## Layout

```text
WORKSPACE_DIR/
├── shop/                              # The clone, on its default branch
│   └── repositories/api, repositories/web
└── .worktrees/                        # Hidden, so the workspace never lists it as a project
    └── <conversation id>/
        ├── T-3/                       # Task folder, the cwd of the task's agents
        │   └── repositories/api       # A worktree of shop/repositories/api on feat/T-3-login-api
        └── conversation/              # The working tree of delegations with no artifact
```

- The task folder mirrors the project: every repository the task touches is a worktree at the same relative path.
  Files outside the repositories (a README at the root of a plain folder) are not copied, since a copy would drift
  from the project; an agent reads them from the project folder.
- Only the repositories the task touches get a worktree. An agent that needs another one asks for it, and the server
  adds it to the task folder.
- A repository that holds other clones inside its own folder gets their paths in `.git/info/exclude`, shared by
  every worktree, so its status stays clean without changing the user's `.gitignore`.
- The folder lives under `WORKSPACE_DIR`, so it shares the clones' volume in Docker.

## Life of a task folder

1. **Prepare.** On the first delegation of a role that modifies files, the server creates the branch from the base
   the task names (the default branch otherwise), or reuses the branch when it exists, at its tip. A failure on one
   repository rolls back the worktrees and branches already created for the task.
2. **Set up.** The server copies the git-ignored files the project lists (such as `.env` or
   `.claude/settings.local.json`) and runs the project's setup command (installing dependencies). Projects created from a template use the template's stack and setup; for any
   other project the command comes from the project's settings, or from its lockfile when none is set. The server
   never assumes a package manager.
3. **Work.** Every agent session of the task starts with the task folder as `cwd`. Before every `session/load` the
   server checks that the folder exists.
4. **Release.** When the task is done or dropped, the server removes the worktrees without forcing, inner ones first,
   and stops at the first refusal, so uncommitted work stays and reaches the user. Removing a worktree that holds
   others deletes their files with no check, even without `--force`, because the outer repository ignores them; the
   order is what protects them. The server then prunes every clone it touched. A branch is deleted only once the
   remote shows it merged: `git merge-base --is-ancestor` for a merge, `git cherry` for a squash, since
   `git branch -d` compares with the clone's checkout. A removed folder ends the sessions that used it: the next
   delegation starts a new session.

Git operations on one clone run one at a time, fetch included, behind a lock per clone; the file lock of the storage
module covers a second process on the same clone.

### What a project configures

A project lists what its task folders need in `.arc/project.json` in the project folder, read from there for every
new task folder:

```json
{
  "copy": [".env", ".claude/settings.local.json"],
  "setup": "make deps"
}
```

- `copy`: git-ignored paths, relative to the project folder, copied into a new task folder when they exist. A path
  that leaves the project folder is ignored.
- `setup`: a command run once in a new task folder. Without it, each new worktree runs the command its lockfile
  implies (`pnpm install --frozen-lockfile`, `npm ci`, `yarn install`, `bun install --frozen-lockfile`, `uv sync`,
  `poetry install`, `bundle install`, `composer install`), and none when it has no lockfile.
- A set-up command or a copy that fails does not fail the task folder: the failure is logged and returned with the
  folder, which stays usable; the agent reads what the set-up reported at the start of its first prompt.

Branches come from the task: the one recorded on it, else `feat/<task id>-<slug of its title>-<conversation tag>`,
which the server records on the task when it prepares the folder. The tag is six hex characters of the SHA-256 of the
conversation id: task ids restart in every conversation, and git refuses to check out one branch in two worktrees. A
delegation with no artifact uses `arc/<conversation id>`, and a prototype of the UX designer
`design/<task id>-<slug>-<conversation tag>` in a folder named `<task id>-design`.

## Agent sessions

Sessions already live per conversation, role, project and task, so the task folder becomes their `cwd` with no new
key. Which roles work in a task folder is part of their delegation contract (`worktree`): the developer, the code
reviewer and QA share the folder of the task, the UX designer has a prototype folder of its own, and a feature, the
roles that only plan, GIT_OPS and a project with no repository keep today's folders. Existing sessions, created in the
project folder, move as follows:

- Claude Code, Codex and Copilot take the new `cwd` on `session/load`.
- Antigravity loads the session but keeps its original directory (`IAgentPort.keepsSessionDirectory`), so the
  binding records the folder a session was created in and a session created elsewhere, or with no folder recorded,
  is replaced by a new one.

A `session/load` into a directory that no longer exists fails for Claude Code (`-32602 cwd does not exist`) and
Copilot (`-32603 … Directory does not exist`). Antigravity loads but every tool fails. Codex loads and quietly runs in
the user's home directory, which is the reason for the existence check before every load: with the folder gone, the
server creates a new session in its place.

## Changes by module

- **workspace**: a port that prepares, extends and releases the task folder, with an adapter running `git worktree`.
- **orchestrator**: `resolveDelegationFolder` resolves the task folder; `findParallelConflict` counts writers per
  working tree; sessions check their folder before loading.
- **agent-definitions**: QA tests in the task folder with no branch switching; the code reviewer runs the project's
  tests and builds there; the developer works on the branch already checked out.
- **artifacts**: a task's `branch` is set when its folder is prepared.
- The skills `orchestrator`, `agent-definitions`, `artifacts` and `agent-port` change in the same commits.

## Spike results

| Spike | Question | Answer |
|---|---|---|
| [`spikes/worktree-layout`](../spikes/worktree-layout/README.md) | Can a task folder mirror a project with nested clones, and stay safe for the clones? | Yes, in every layout tested |
| [`spikes/worktree-agents`](../spikes/worktree-agents/README.md) | Do the agent CLIs work, commit and resume with a worktree as `cwd`? | Yes for all four; migration and removal differ |
| [`spikes/worktree-remotes`](../spikes/worktree-remotes/README.md) | Push, `gh`, merged branches and removal of nested worktrees | Push and `gh` work from a task folder; inner worktrees go first |
| [`spikes/cli-trust`](../spikes/cli-trust/README.md) | Do the CLIs trust a new folder and load what the repository ships? | Yes, with no prompt; Copilot skips project MCP servers |

**Layout** (`spikes/worktree-layout`, git 2.54 on macOS):

- Single repository, plain folder with two clones, and repository with git-ignored clones inside: each task folder
  had its worktrees on the task branch at the same relative paths, and each clone kept its HEAD, branch and status.
- A commit in a task folder showed in the clone as a branch, without a checkout.
- Git refused a branch already used by another worktree (`fatal: 'feat/new' is already used by worktree at '<path>'`)
  and the default branch, which the clone holds checked out.
- Removing a worktree with changes failed without `--force` (`contains modified or untracked files`); a folder
  deleted by hand was cleared by `git worktree prune`; branches stayed.
- Two prepares at once on one clone, ten times, and a prepare racing a `git fetch`, ten times: no error and no stale
  lock. The sample is small, hence the lock per clone.
- Preparing one repository took a median of 32 ms and releasing it 25 ms; two repositories, 74 ms and 54 ms. A
  worktree of 2 000 files took 8.2 MB against 8.4 MB for a full clone: the saving is the `.git` it shares.

**Agents** (`spikes/worktree-agents`, Claude Code, Codex, Copilot and Antigravity over ACP, with the permission
presets of the server):

| Check | Claude Code | Codex | Copilot | Antigravity |
|---|---|---|---|---|
| Runs and writes in the worktree, the clone stays clean | Yes | Yes | Yes | Yes |
| Commits on the task branch | Yes | Yes | Yes | Yes |
| Resumes with `session/load` after a restart | Yes | Yes | Yes | Yes |
| A session of the clone loaded with the worktree as `cwd` | Moves | Moves | Moves | Keeps the clone |
| `session/load` after the worktree is removed | Refused | Runs in the home directory | Refused | Loads, tools fail |

### What a repository brings into a task folder

With the server's permission presets no CLI asked to trust a new task folder and none wrote a trusted-folder entry
in its global configuration (`spikes/cli-trust`):

| | Hooks | Instructions | Skills | Project MCP servers |
|---|---|---|---|---|
| Claude Code | Run | Loaded | Loaded | Started, no approval asked |
| Codex | Not observed | Loaded | Loaded | Started |
| Copilot | Run | Loaded | Loaded | Skipped as untrusted, silently; started with `COPILOT_ALLOW_ALL=true` |
| Antigravity | Run | Loaded | Loaded | Started |

- The hooks of a repository run shell commands with no prompt. Agents already run with full autonomy, so this adds
  no power, but the settings page says so next to adding a repository.
- The server passes `COPILOT_ALLOW_ALL=true` to the Copilot process, so a project's MCP servers start; writing each
  task folder to Copilot's trusted folders would grow that list by one entry per task.
- Claude Code keeps one transcript folder per `cwd` under `~/.claude/projects/`, so every task folder adds one; it is
  removed with the task once its session will not be resumed.

**Remotes and removal** (`spikes/worktree-remotes`):

- A task folder pushed its branch with upstream tracking to a bare remote, also from nested clones with remotes of
  their own, while each clone kept its checkout.
- `gh` run inside a worktree resolved the GitHub repository from its remote (read-only commands only).
- After `fetch --prune`, a branch merged and deleted on the remote showed as `[gone]`.

## Still to verify

- A task folder is released when its task is done or cancelled; the folders of a conversation that is deleted stay
  until released by hand.
- The task's base branch (`baseBranch` of the request) has no field on the board yet, so every new branch starts from
  the branch the clone has checked out.
- An agent that needs another repository of its project gets it from the next delegation, which prepares the
  repositories of the task's pull requests; there is no request an agent can write to extend its folder at once.
- Submodules are not initialised in a task folder.

- Opening a pull request from a task folder against a real repository.
- Codex project hooks, which never ran in the spike, whether from a wrong format or a trust step not found.

## Delivery order

| # | Delivers | State |
|---|---|---|
| 1 | Task folders: prepare, set-up command, release, lock per clone | Delivered (`ITaskFoldersPort` in the workspace module) |
| 2 | Sessions in the task folder, existence check, replacement of Antigravity sessions | Delivered (planner and release of the orchestrator module, `AgentRoundService`) |
| 3 | Prompts of QA, code reviewer and developer for the task folder | Delivered (the UX designer prompt still describes creating its own branch, which works in its folder) |
| 4 | Preview of each task from its own folder (see [live preview](hosts-push-and-preview.md#3-live-preview)) | Delivered (the `preview` module resolves a task through `ITaskFoldersPort`; the preview panel offers the project and the tasks whose folder exists) |
| 5 | Optional setting for several developers at once | Delivered (`PARALLEL_DEVELOPERS`, off by default) |
