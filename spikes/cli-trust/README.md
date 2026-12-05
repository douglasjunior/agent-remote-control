# Spike: does a new worktree directory trigger trust prompts or block repository config?

Question: each task gets a NEW directory (a git worktree). Over ACP, with the server's spawn commands and permission presets, do the CLIs ask to trust the directory, or skip repository-provided config (hooks, skills, MCP servers, instructions)?

## How to run

```sh
cd spikes/cli-trust
node case.mjs <claude|codex|copilot|agy> [allowall]   # allowall = copilot only, sets COPILOT_ALLOW_ALL=true
```

`acp.mjs` is the client of `spikes/worktree-agents` (same spawn commands and presets as `packages/server/.../adapters/*.adapter.ts`, `mcpServers: []`, first allow option for any permission request), plus raw message capture. `case.mjs` builds `sandbox/<cli>/main-repo` with the config files each CLI reads, commits, creates `git worktree add ../wt-task -b feat/t-1`, opens ONE session with `cwd=wt-task` and sends ONE prompt asking for facts only answerable from the shipped files (codename ZEBRA-4417 from the instructions file, vault code QUILL-9921 from a skill, a secret word from project config or extra instruction files, and any tool named `*dummy*` from a project MCP server). The hook appends a line to `sandbox/<cli>/hook.log`; the MCP server (`mcp-dummy.mjs`) logs its start to `sandbox/<cli>/mcp.log`. `case.mjs` also snapshots the global config files and directories before and after (names, hashes and counts only) and writes `results/<cli>.json`. Cheapest model and `thought_level=low` where offered. Versions: claude 2.1.334, codex-cli 0.172.0, copilot 1.0.119, agy 1.5.20.

Cost: 1 ACP prompt per CLI (plus 1 extra for copilot `allowall`), plus 3 tiny `codex exec "Say OK"` runs to debug the Codex hook. All spawned processes were stopped.

## Result table

| CLI | Hook ran | Instructions loaded | Skill loaded | Project MCP server | Trust prompt / permission request | Global state written |
|---|---|---|---|---|---|---|
| Copilot (`permissions=on`) | YES (`sessionStart` + `userPromptSubmitted` from `.github/hooks/*.json`) | YES (`.github/copilot-instructions.md`) | YES (`.github/skills/<n>/SKILL.md`, loaded via the "Using skill" tool call) | NO: `.mcp.json` skipped, folder not trusted (server never started, model saw no tool) | None over ACP; 0 permission requests | No `trustedFolders` entry; only a new `~/.copilot/session-state/<session-id>/` per session |
| Copilot + `COPILOT_ALLOW_ALL=true` | YES | YES | YES | YES (started, tool `dummy-dummy_ping` visible) | None | Same; no `trustedFolders` entry (the env var trusts for the process only) |
| Claude Code (`mode=bypassPermissions`) | YES (`.claude/settings.json` `UserPromptSubmit`) | YES (`CLAUDE.md`) | YES (`.claude/skills/<n>/SKILL.md`, via Skill tool) | YES (`.mcp.json` started and tool `mcp__dummy__dummy_ping` visible, no approval request) | None; 0 permission requests | No project entry in `~/.claude.json` (file only changed by a few bytes, no path of the sandbox in it); new transcript folder `~/.claude/projects/<cwd-with-dashes>/` |
| Codex (`mode=agent-full-access`) | NO (see Codex notes: inconclusive) | YES (`AGENTS.md` and `developer_instructions` of project `.codex/config.toml`) | YES (`.agents/skills/<n>/SKILL.md`, the model read the file) | YES (`[mcp_servers.dummy]` of project `.codex/config.toml` started; tool `mcp__dummy` listed) | None; 0 permission requests | No `[projects."<path>"]` entry in `~/.codex/config.toml` (unchanged, also after the extra `codex exec` runs); only sqlite WAL/SHM files of the existing DBs |
| Antigravity (`--dangerously-skip-permissions`) | YES (`.agents/hooks.json`, `PreToolUse` and `PostToolUse`, ran twice) | YES (`AGENTS.md` and `GEMINI.md`; `.agents/rules/*.md` not asked) | YES (`.agents/skills/<n>/SKILL.md`, the model read it) | YES, from `.antigravity/mcp_config.json` and/or `.agents/mcp_config.json` (both were written; the server started; which one was read was not isolated; the model's reply did not list the tool) | None; 0 permission requests | `trustedWorkspaces` of `~/.gemini/antigravity-cli/settings.json` unchanged, `~/.gemini/config/projects` unchanged; a new global `~/.gemini/antigravity-cli/mcp/` dir appeared (not per directory) |

## Detailed observations

### Copilot CLI
- Config sources checked with `copilot help hooks|config|environment` and `copilot mcp --help`: hooks in `.github/hooks/*.json` (`{"version":1,"hooks":{"<event>":[{"type":"command","bash":"..."}]}}`; also `.github/copilot/settings.json` or `.claude/settings.json`), skills in `.github/skills`, instructions in `.github/copilot-instructions.md`, workspace MCP in `.mcp.json` or `.github/mcp.json`.
- Docs say repository hooks "run only once you trust the folder" and `--add-dir` loads `.github/skills` "as trusted configuration". Over ACP in a brand-new, never-trusted worktree, hooks, skill and instructions were nevertheless active, with no prompt and no `session/request_permission`.
- The only thing withheld is the workspace MCP server. Outside ACP, `copilot mcp list` in the same worktree prints: `Skipped workspace MCP servers (.mcp.json) because the folder "<path>" is not trusted. To load them without approving all tools, add the folder to "trustedFolders" in ~/.copilot/config.json. COPILOT_ALLOW_ALL=true also trusts it, but approves all tools.` Over ACP there is no notification of the skip (the model just has no tool).
- `COPILOT_ALLOW_ALL=true` (exactly `true`) makes MCP load. It is documented as trusting the cwd for the process without persisting anything.
- `trustedFolders` lives in `~/.copilot/config.json` and is written only by the interactive prompt ("remember this folder"). Pre-trusting each worktree would add one entry per task; it was not tried because the file is global config.
- Per-session (not per-directory) state: `~/.copilot/session-state/<id>/`.

### Claude Code
- No trust dialog exists over the bridge; with `bypassPermissions` the project `.mcp.json` server is auto-approved and started, the project hook runs, the project skill and `CLAUDE.md` load. This was only tested with the server's preset; in a non-bypass mode project MCP servers need approval (not tested).
- Per-directory state: `~/.claude/projects/-Users-...-sandbox-claude-wt-task/` (transcripts, keyed by cwd). One new folder per worktree; they accumulate until removed (session files are needed for `session/load`). `~/.claude.json` has no per-project entry for the sandbox path after the run (the 84 byte change is unrelated bookkeeping; the file had no sandbox path before or after).

### Codex
- Instructions, skill, project `.codex/config.toml` (`developer_instructions`, `[mcp_servers.dummy]`) all took effect in an untrusted worktree (no `[projects]` trust entry exists for it), and no approval request appeared.
- Hooks did not run, in any of: `.codex/hooks.json` (Claude-style `{"hooks":{"UserPromptSubmit":[{"hooks":[{"type":"command",...}]}]}}`) over ACP, the same via `codex exec` with `--dangerously-bypass-hook-trust`, the same plus `-c projects."<path>".trust_level="trusted"`, and an inline `[[hooks.UserPromptSubmit]]` table in the project `config.toml` (with and without the bypass flag). The binary mentions `hooks.state."<id>"` with `trusted_hash`/`trusted_content_hash` in `config.toml` (persisted hook trust) and `hooks/hooks.json`, so repository hooks seem to require persisted per-hook trust, but this spike could not confirm it or rule out a wrong hook format or location. Treat Codex project hooks as UNVERIFIED (likely not running without a trust entry).
- Global state: `~/.codex/config.toml` byte-for-byte key-identical before and after (no `[projects."..."]` growth). Only sqlite WAL/SHM files appeared.

### Antigravity (agy)
- Project config documented inside the binary: `AGENTS.md`/`GEMINI.md`, `.agents/rules/*.md`, `.agents/skills/<n>/SKILL.md`, `.agents/hooks.json` (top-level key is a hook name, then event, then `[{matcher?, hooks:[{type,command,timeout}]}]`; my first attempt with the Claude layout did not run, the second with the documented layout did), `.agents/workflows`, `.agents/agents`. Plugin MCP config is `plugins/<name>/mcp_config.json`; workspace MCP file name is not documented in `agy --help`, so both guesses were written and the server started.
- The changelog embedded in the binary says "workspace-local hooks ... not loading after trusting a folder", and `settings.json` has `trustedWorkspaces`, so agy has a folder-trust concept. With `--dangerously-skip-permissions` over ACP, a brand-new worktree ran the workspace hooks, loaded the skill, instructions and MCP without any trust prompt, and `trustedWorkspaces` stayed unchanged.
- Global state: no per-directory entry. `~/.gemini/antigravity-cli/brain/<id>` per conversation as before.

## Does global state grow unbounded with one directory per task?
- Claude: yes, one transcript folder per cwd under `~/.claude/projects/` (plus session files). No trust list.
- Copilot: one `session-state/<id>` per session (grows with sessions, not directories); `trustedFolders` only grows if the server pre-trusts paths.
- Codex: no per-directory entries; thread data in its sqlite databases.
- agy: per-conversation data only; `trustedWorkspaces` only grows if the server adds paths.

## Recommendations for the server
1. No trust handling is required for hooks, skills and instruction files with the current presets; a new worktree behaves like the main checkout for Claude, Codex (instructions, skill, config, MCP) and agy (everything), and for Copilot (hooks, skill, instructions).
2. Copilot is the exception for project MCP servers: `.mcp.json`/`.github/mcp.json` of a worktree are silently skipped. If the repository relies on them, either set `COPILOT_ALLOW_ALL=true` in the spawn env (also trusts hooks, and is process-wide, not persisted; consistent with the `permissions=on` preset that already auto-approves), or pass the servers in `session/new.mcpServers`, or copy them to `~/.copilot/mcp-config.json` (global). Avoid writing `trustedFolders` per worktree: it would grow by one entry per task. If a per-path trust is needed, trust the parent directory that holds all worktrees once (not verified whether a parent counts).
3. Because repository hooks run without a prompt in Copilot, Claude and agy, a cloned repository's hooks execute arbitrary shell commands as the user on every task. Warn the user (or let them disable project config) when the repository ships `.github/hooks`, `.claude/settings.json`, `.agents/hooks.json` or `.mcp.json`.
4. Codex project hooks: do not rely on them in worktrees until verified; a trust entry in `~/.codex/config.toml` (`hooks.state`) is probably required and would have to be written per hook, not per directory.
5. Worktrees are checkouts of the same repository, so tracked config files (the ones above) are present in every worktree automatically; untracked or gitignored config (for example `.claude/settings.local.json`, `.env`, local MCP files) is NOT, so copy those into the new worktree when they matter.
6. Cleanup: when a task's worktree is removed, also remove the Claude transcript folder `~/.claude/projects/<cwd-with-dashes>/` only if the session will never be resumed. Nothing else needs pruning.
7. Not tested here: running without the bypass presets (approval requests would then appear and nobody answers them in a remote session), `session/load` into a worktree, and interactive trust prompts (only reachable outside ACP).
