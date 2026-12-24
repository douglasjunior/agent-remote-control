# Agent Tools

The tools a tool session offers, built by `AgentToolCatalogService` from the role's `ArtifactAccess` and
`IAgentSkillsPort.writesSkills`, and read back into requests by `AgentToolRequestService`. Read before changing a
tool, a schema or the instructions.

## Rules

- The tools are the only way agents reach the board, the skills, the projects, the previews and the undo of a direct
  change. Each carries out one `AgentRequest` through `RunAgentRequestUseCase.execute`, whose checks and messages are
  the tool's.
- A tool answers within seconds: Cursor cancels a call after 60 s. Questions to the user, `<delegate>`,
  `<attachment>` and the final response wait for a person or end the turn, so they are tags of the response.
- A schema carries what an argument means and the rules of the call (which arguments go together, what a left-out one
  does); the prompts and skills say only when and why a role calls the tool. A rule said in the schema is said once,
  in the tool description or in the property, never both.
- The skill catalog goes in the `instructions`, never in a tool description, which most CLIs never show the model;
  one tool per skill does not work either. `skill_read` keeps a neutral description.
- Schemas do not set `additionalProperties: false`: unknown arguments are ignored (Antigravity adds
  `toolSummary`), and an unreadable value fails the call with a reason.
- Every list property also takes a comma-separated string; ids are written as `T-1` whatever their case.

## Tools by access

| Tool | Offered to | Input |
|---|---|---|
| `artifact_list` | every role | `type` (array of `feature`, `task`; not for `scope: 'task'`, which lists tasks only), `status` (array of the statuses plus `all`), `parent` (id, `none` for the roots), `project` |
| `artifact_read` | every role | `ids` (required), `tree` (boolean, only for `scope: 'tree'`) |
| `artifact_create` | `create` | `type` and `title` (required), `parent`, `project` (a task), `projects` (a feature), `depends_on`, one `<kind>_refinement` per refinement kind (with the `refinement` field, each described with what it takes when left out: the feature's state while pending or skipped, else the default), `sections` (`{ name, content }`, `name` among `overview` and the role's `sections`) |
| `artifact_update` | a role with any section or field | `id` (required); one property per field of the role: `title`, `status` (every status but `frozen`), `parent` (`none` clears), `project` (a task) and `projects` (a feature), both under the role's `project` field, `depends_on` (empty clears), one `<kind>_refinement` per refinement kind, `branch` (`none` clears), `pull_requests` (`{ url, title, repository, state }`); `sections` (`{ name, content, mode }`, `mode` `replace` or `append`) when the role writes any; `note` |
| `artifact_comment` | every role | `id` and `text` (required) |
| `skill_read` | every role | `names` (required) |
| `skill_list` | `writesSkills` | none |
| `skill_write` | `writesSkills` | `name`, `description`, `roles` (enum of the registry roles) and `content`, all required |
| `project_create` | `projects.create` (CEO, GIT_OPS) | `name` (required), `template` (enum `PROJECT_TEMPLATE_IDS`, defaults to `web-app`); returns the folder name, template description and `AGENTS.md` reminder |
| `project_get_preview` | `projects.setPreview` (TECH_LEAD) | `project` (required); answers the recorded preview as the JSON input of `project_set_preview` that records it unchanged, `project` and `revision` included (`previewAsRequest`, a field at its default left out), or that none is recorded (`ReadProjectPreviewUseCase`) |
| `project_set_preview` | `projects.setPreview` (TECH_LEAD) | `project` and `services` (required), `revision` (the one `project_get_preview` answered; left out when none is recorded), `setup`: arrays of objects (`setup`: `name`, `command`, `directory`; `services`: `name`, `command`, `directory`, `web`, `depends_on`, `cleanup_command`, `prepare_command`, `build_command`, `output_dir`), a field outside `PREVIEW_SETUP_KEYS` or `PREVIEW_SERVICE_KEYS` refused, read by `readProjectPreview` (`utils/project-preview-request.util.ts`) and recorded by `RecordProjectPreviewUseCase`: every broken rule listed, a preview no longer at `revision` a conflict that records nothing and answers what it holds now; replaces the recorded preview, which stops the project's running previews, and answers its new revision |
| `project_get_variables` | `projects.setPreview` (TECH_LEAD) | `project` (required); answers, per service of the recorded preview, its keys and whether each has a value, never a value (`ListVariableKeysUseCase`, worded by `variablesListText`); a project with no recorded preview is refused with `projectVariables.noRecordedPreview` |
| `project_add_variables` | `projects.setPreview` (TECH_LEAD) | `project`, `service` and `keys` (all required, `keys` a list); adds the keys the service lacks with no value and answers its resulting keys (`AddVariableKeysUseCase`); a key that exists changes nothing; an unknown project or service, no recorded preview, an invalid or reserved key, or more than 64 keys in the service is refused with a reason and a `code` (`refusalText`) and adds nothing. No tool deletes a key, sets or changes a value or reads one: the person fills them in the web app |
| `preview_show` | `projects.showPreview` (CEO, TECH_LEAD) | `project` or `task` (each property says to pass exactly one of them), `service` (its property says what it does: left out, the preview the user chose last in this conversation, else the first web service, and the user's choice stays; named, that web service, which becomes the user's choice); the description says a failed service answers with the end of its output and a preview still starting answers what it is doing, to call again to keep waiting. Starts its dev preview with what it needs as a retry (what failed starts again, so a call after a fix shows the fix), waits up to `SHOW_PREVIEW_TIMEOUT_MS` (30 s) until it runs or something on its way fails, and emits `preview.focus`; a project without a preview fails saying it is recorded with `project_set_preview` before it can be shown |
| `task_undo` | `undo` (CEO) | `task` (required); its description names a standalone task worked as a direct change, done or unfinished. Restores a task that holds a direct-change claim or recorded direct-change commits under an atomic project claim (stashes uncommitted changes if dirty, reverts `directCommits` newest first after default branch / ancestor / no-merge checks, drops stash on success or pops it on failure, releases `directClaim`) and marks it `cancelled` |

With the built-in roles: the CEO gets the eight board/skill tools plus `project_create`, `preview_show` and `task_undo`, its update with `title`, `status`, `parent`, `project`, `depends_on`,
every refinement, `sections` (`overview`) and `note`; the developer gets `artifact_list`, `artifact_read`,
`artifact_update` (`branch`, `pull_requests`, `sections` with `implementation_notes`, `note`), `artifact_comment`
and `skill_read`; the code reviewer the first five; GIT_OPS gets `artifact_list`, `artifact_read`, `artifact_update`, `artifact_comment`, `skill_read` and `project_create`; IT
support gets `artifact_list`, `artifact_read`, `artifact_comment` and `skill_read`; the Tech Lead gets
the five board tools and `skill_read`, plus `project_get_preview`, `project_set_preview`, `project_get_variables`, `project_add_variables` and `preview_show`.

## Results

`RunAgentToolUseCase` returns the body of the request's result as `{ status: 'done', text, isError }`, `isError` when
the request failed; arguments that could not be read answer `<reason> (in <tool>)`. A creation returns the new id. Each
call logs `[Agent Tool Call] Conversation, Role, Tool, Failed` in the log context of its conversation, and a failure
also logs `[Agent Request Failed]`. `skill_read` and `skill_write` reach the channel as the `skill` activity of the
agent.

## Instructions

```text
The board of this conversation and the skills of your team are reached through the tools of this server, and the skills of your role are listed below.

Skills (read one in full with skill_read before the work it describes):
- <name>: <description>
```

The list is `IAgentSkillsPort.list(role)` at `initialize`, or `Your role has no skills.` Codex shows the model only the
first line, so that line must keep standing on its own.

## What the agent is taught

Every prompt and skill (`agent-definitions` skill, "Tools") names each tool by its bare name and the server as `arc`
(`AGENT_TOOLS_SERVER_NAME`) where the tools are introduced, never a prefixed form such as `mcp__arc__artifact_update`,
since each CLI prefixes the name its own way. Changing a tool's name or what it returns changes those texts in the
same change.
