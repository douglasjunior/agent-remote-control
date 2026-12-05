# Spike: agent CLIs over ACP with git worktrees

Question: can the server run one ACP session per task with a git worktree as `cwd`, and move existing sessions to a worktree?

## How to run

```sh
cd spikes/worktree-agents
npm install --no-package-lock
node probe.mjs <claude|codex|copilot|agy>   # initialize + session/new in tmpdir, prints capabilities and config options (no prompt, no cost)
node run.mjs   <claude|codex|copilot|agy>   # scenarios 1-4 and 6; raw results in results/<cli>.json
```

`acp.mjs` is a minimal JSON-RPC (ndjson over stdio) ACP client. It spawns each CLI exactly as the server adapters do (Claude: `claude-agent-acp` bridge with `CLAUDE_CODE_EXECUTABLE`; Codex: `codex-acp` bridge with `CODEX_PATH`; Copilot: `copilot --acp --stdio`; agy: `agy acp --process-per-session --dangerously-skip-permissions`), sends `initialize` (`clientCapabilities.session.notices`), `session/new {cwd, mcpServers: []}`, applies the adapter presets through `session/set_config_option` (claude `mode=bypassPermissions`, codex `mode=agent-full-access`, copilot `permissions=on`), answers `session/request_permission` with the first allow option, and restarts the process between scenarios. Cheapest model and `thought_level=low` where offered: claude `haiku`, codex `gpt-5.6-luna`, copilot `claude-haiku-4.5` (no effort option), agy `gemini-4-hydrogen`. Sandboxes are created under `sandbox/<cli>/{main-repo,wt-task}` (gitignored): `main-repo` on `main`, `wt-task` is `git worktree add ../wt-task -b feat/t-1`. In the worktree `.git` is a file (`gitdir: .../main-repo/.git/worktrees/wt-task`).

Versions: claude 2.1.334 (bridge 0.93.0), codex-cli 0.172.0 (bridge 2.5.0), copilot 1.0.117, agy 1.5.20.

## Results

All four CLIs start and advertise `loadSession: true` in `initialize`. No `session/request_permission` was raised in any scenario (presets bypass them), and no trust prompt appeared for any new directory.

| Scenario | claude | codex | copilot | agy |
|---|---|---|---|---|
| 1. session/new cwd=worktree; branch, pwd, hello.txt | PASS: `feat/t-1`, worktree path; hello.txt only in worktree; main clean | PASS (same) | PASS, but the reply is polluted by an extra leading text chunk `Info: <path>/hello.txt` before the two outputs | PASS (same) |
| 2. commit | PASS: commit on `feat/t-1`, `main` unchanged | PASS | PASS | PASS |
| 3. restart + session/load, cwd=worktree, "what file?" | PASS: `hello.txt` | PASS | PASS | PASS |
| 4. session created with cwd=main-repo, then session/load with cwd=worktree; `pwd` | PASS: uses the NEW cwd (worktree) | PASS: uses the NEW cwd | PASS: uses the NEW cwd | FAIL (silent): load succeeds but `pwd` is still the ORIGINAL cwd (`main-repo`); the new cwd is ignored |
| 6. `git worktree remove`, then session/load with the removed cwd | `session/load` rejected: `-32602 Invalid params: cwd does not exist on the machine running the agent: <path>` | load succeeds, but the session silently runs in the home directory (`pwd` = the user's home directory) | `session/load` rejected: `-32603 session construction failed: Directory does not exist or cannot be accessed: <path>` | load succeeds; the worktree dir is not recreated; tool calls fail (`no such directory`) |

Notes:
- Nobody recreates the removed directory.
- agy uses the session's original cwd on load, and that was `main-repo` in scenario 4. Since agy runs with `--process-per-session`, the worker is rooted in the cwd given at creation. Moving an agy session to a worktree is not possible through `session/load`.
- Worktree `.git` file: none of the CLIs had problems; `git` commands, edits and commits worked normally in all four.
- Cost: about 7 prompts per CLI in total, all tiny.

## Directory trust findings

- No trust or approval prompt appeared for the new directories, but the runs used bypass presets (claude `bypassPermissions`, codex `agent-full-access`, copilot `permissions=on`, agy `--dangerously-skip-permissions`), exactly as production does, so this is the production-relevant result.
- Claude Code: `~/.claude.json` has no per-project entries for the sandbox paths after the run; the CLI keys session transcripts by path in `~/.claude/projects/<path-with-dashes>/` (one folder per cwd, so one per worktree). Loading a session created in another cwd worked (scenario 4).
- Codex: `~/.codex/config.toml` gained no `[projects."<path>"]` trust entry.
- Copilot: `~/.copilot/config.json` gained no trusted folder entry. Copilot has `--add-dir`, `--allow-all-paths` and `--allow-all` flags for path verification; `permissions=on` was enough here. Hooks and `.github/skills` of a new directory may require trust (`--dangerously-bypass-hook-trust` exists); not exercised.
- agy: session data lives in `~/.gemini/antigravity-cli/brain/<id>`; nothing path-specific to approve with the skip-permissions flag.
- Not tested: running without the bypass presets (would involve per-directory approvals) and project-level config/hook trust in repositories that have such files. The sandbox repos have none.

## Recommendations for the production design

1. Session per task with the worktree as cwd works on all four CLIs: pass the worktree path to `session/new`; git, pwd, file edits and commits behave correctly with the `.git` file.
2. Resume with `session/load` using the worktree path works on all four when the directory exists. Always check that the directory exists before `session/load` (and recreate the worktree if needed): codex otherwise silently falls back to the home directory, which is dangerous because tools would run outside the repo, and agy runs with a broken cwd.
3. Migration of existing sessions (cwd main-repo to worktree) via `session/load` with a new cwd works for claude, codex and copilot. For agy it does not: the original cwd is kept silently. Verify after loading (or avoid the migration) and create a new session for agy tasks, passing the context in the first prompt. A safe generic guard: after load, ask nothing, but record `cwd` per session and, for agy, never change it.
4. Removing a worktree: stop or close the session first (or drop its stored session id). A later `session/load` fails (claude, copilot) or degrades silently (codex, agy), so treat a removed worktree as end of life of the session, and do not resume it without recreating the directory.
5. Trust and setup per new directory: no setup was needed with the bypass presets, and no per-directory entries are written, so creating a new directory per task costs nothing. Keep the presets, since without them each new directory may raise approval requests that nobody answers in a remote session.
6. Copilot's first message chunk can carry an `Info: <path>` notice; strip or ignore it if the reply is parsed.
7. Worktrees should live in a stable location outside the main checkout to keep claude's per-path transcript folders predictable (one per worktree).
