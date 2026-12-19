# Agent Skills

Every skill is an `AgentSkillDefinition` (`models/agent-skill-definition.model.ts`): `name`, `description`, the `roles`
whose catalog lists it, and `buildContent(context)`, built when read from a `SkillContext`: the `team` and the `artifacts`
access of the reader, its `rolePrompt` (the role's full system prompt), the `agentInterface` of its session and the
`workspaceDir`. A passage that teaches a board or skill request has a variant per interface (the tags with their
grammar, the tools by bare name); the `<delegate>`, `<question>` and `<attachment>` grammar is the same on both, and a
description, shown in the catalog of both interfaces, names no request tag.

## Built-in skills

One `skills/<name>.skill.ts` constant each, named from `SKILL_NAMES` (`constants/skill-names.constant.ts`, where the
prompts and other skills take the names too), listed in `BUILT_IN_SKILLS` (`constants/built-in-skills.constant.ts`).

| Roles | Skills |
|---|---|
| CEO | `agent-team`, `artifact-board`, `delegation-protocol`, `response-protocol`, `workspace-navigation`, `skill-authoring` |
| Every executor (GIT_OPS, PRODUCT_OWNER, UX_DESIGNER, TECH_LEAD, DEVELOPER, CODE_REVIEWER, QA) | `board-requests` |
| Every executor and IT_SUPPORT | `role-guide` |
| CEO, PRODUCT_OWNER, UX_DESIGNER, TECH_LEAD, IT_SUPPORT | `asking-the-user` |
| DEVELOPER, GIT_OPS | `git-remote` |
| GIT_OPS | `repository-setup` |
| TECH_LEAD | `project-preview` |
| CODE_REVIEWER | `review-publishing` |
| DEVELOPER, CODE_REVIEWER, QA | `running-checks` |
| QA | `running-the-app`, `web-ui-testing`, `api-testing`, `mobile-testing` |
| UX_DESIGNER | `layout-composition`, `motion`, `data-visualization`, `design-systems`, `mockups`, `ux-writing`, `visual-polish` |
| UX_DESIGNER, DEVELOPER | `visual-foundations`, `responsive-mobile`, `interaction-states`, `accessibility` |

### `role-guide`

Returns `SkillContext.rolePrompt`, the full system prompt of the reader's role (`AgentSkillsService` builds it with
`getSystemPrompt(role, agentInterface)`, for the interface of the session reading it), for a session whose history
has lost it. A reader that browses skills for the user (`readAny`) gets the tags prompt of the first role the skill names.

### `asking-the-user`

The guide to asking the user in full (`skills/asking-the-user.skill.ts`); the essentials are inline in
`USER_QUESTIONS_BRIEF`. It references each role's own scope and round limits without restating them, and covers the
grammar, options without "Other", the recommended option first and marked `recommended` (assumed when the user does not
reply in time, so never on a question that asks for consent: saving, deleting, putting online, spending, anything
irreversible) and worded so accepting it is an informed decision, the text outside the tags as the context so each
question stands on its own, a `rationale` always filled in plain language without jargon, facts looked up before asking,
keeping rounds short by assuming recommended defaults for secondary details as explicit assumptions without a separate
confirmation round, and the `<user_answers>` format, with `<attachment path="…"/>` for files the user attaches and
`status="timed_out"` for an answer assumed because the user was absent.

### `git-remote`, `repository-setup` and `review-publishing`

Procedures that touch a Git hosting provider, each for the roles that need it:

- `git-remote` (DEVELOPER, GIT_OPS): finding the provider with `git remote -v` and using its MCP tools, then its
  official CLI, with no `curl` or raw REST fallback; pushing only the given branch; one pull request per repository the task changes, all from the task's branch name, titled
  with the task id and title, described from the task and recorded on it with their `repository` (`<pull_request …/>` on the tags interface, the `pull_requests` of `artifact_update` on the tools); merging only on an
  instruction, with checks green, and recording `state="merged"`; authentication failures reported with the exact error.
- `repository-setup` (GIT_OPS): the workspace manifest (`WORKSPACE_MANIFEST_FILE`, a JSON array of
  `{ url, folder, defaultBranch }`, GIT_OPS its only writer), folder naming from the URL, choosing the transport, cloning,
  SSH key setup (an existing key is never overwritten and the private key never printed) and initializing a new repository.
- `review-publishing` (CODE_REVIEWER): the provider tooling, reading the pull request and its checks, publishing each
  finding inline on the new line or in the main discussion, submitting the verdict, and resolving the threads of fixed
  findings on a later review.

### `project-preview`

How to record a project's preview with `project_set_preview` (`skills/project-preview.skill.ts`), read by TECH_LEAD:
a preview is recorded from what `project_get_preview` reads (the request that records it unchanged, with its revision), since the user may edit its commands, and one changed after that read records nothing and answers what it holds now; the preview is ARC's and changes no versioned file of the project; the check
before recording that the project can run as one (every listening process takes the port it is given and fails when
it is taken, every container on a host port the command chooses, every dependency's address given on the command line,
a front reaching its backend through its dev server or a relative address, configuration from a template into an
ignored file, every command unattended in the foreground), and when one fails, nothing recorded that works around it
but the smallest change a developer of the project would accept, brought to the user and made a task once agreed (the
README test and the workarounds it rules out); that a command sets no environment variable unless the app needs it and cannot get it from its own configuration or from
what ARC sets (the usual exception is a dependency's port the app reads under its own name, `DB_PORT={port:mysql}`; port
markers stay in commands and app defaults stay in the app's own configuration), that a service that listens keeps `{port}`
where its tool takes it (`--port {port}`, or `PORT={port}` when the app reads only `PORT`, a `HOST=` assignment being
redundant), installs that never rewrite the lockfile (each manager's frozen mode; a lockfile out of step is a change of the
project or of the task), a missing ignored `.env` copied from the template by a setup step, and `ARC_PREVIEW_NAME`
for what a tool keeps by name; reading the README,
manifests, workspace file and compose files to find every app with a page (each front of a monorepo), its backends and
its backing services; that every command is a command line of the user's login shell, with the functions and
aliases of its startup files (a version manager chosen in the command, a missing version installed by a setup step);
one entry per step and process, never one script that starts several (a setup step runs once, a service stays up, a
`prepare_command` needs a running service and ends); the setup steps (at most `MAX_SETUP_STEPS`, one root install for
a workspace); the services (at most `MAX_PREVIEW_SERVICES`) with `{port}`, `{port:<name>}` and `ARC_PORT_<NAME>`,
`web`, `depends_on`, `cleanup_command` (clears only its own service's leftovers of a crashed run: a container run with
`--name $ARC_PREVIEW_NAME-<service>` removed by `docker rm -f`; no port), `prepare_command` (migrations, seeds; not `migrate && dev`,
which gives them the 60 s the service has to listen) and the build; a front reaching its backend through its dev server proxy at `{port:api}`; and the
grammar with a monorepo example (a tag on the tags interface, the JSON input on the tools interface), whose database is
a compose service started on its own `{port}` under a name of the run, with its cleanup; that a failure is fixed in the
recorded preview, a cause in the project's files going to the user; that homologation and stage credentials are
variables of the service that reads them: it adds their keys with `project_add_variables` (the tag
`<project_add_variables project service keys/>` on the tags interface), reads which keys exist and have a value with
`project_get_variables`, tells the user in the chat to fill them in Preview → Variables and ends its turn, never asks for a
value in the chat and never writes one to a file, a command, the board or a versioned file; that a file generated from variables in a `prepare_command` is one the project ignores
(`git check-ignore`), never versioned; that
steps and services run only through the preview, never by hand; that a preview still starting is shown again to keep
waiting, after `SHOW_PREVIEW_TIMEOUT_MS` on the tags interface and `SHOW_PREVIEW_TOOL_TIMEOUT_MS` on the tools one; and
that what `preview_show` answers is what the user sees, so the user is never asked to check or reload the preview or
ARC, nor handed a `127.0.0.1` address.

### `running-checks`

How to run each check for one file and for one package, read when the agent does not know it for the ecosystem at
hand: non-interactive runs through the project's scripts, the required checks read from the CI workflows (jobs on
`pull_request`, their `run:` steps, working directory, matrix and `paths` filters), the package of a file from its
nearest manifest and the workspace declarations, and the commands of Node (pnpm, npm, yarn; vitest, jest, rstest,
mocha; eslint, biome, prettier; tsc, vue-tsc), turbo, nx, lerna, Python (uv, poetry; pytest, ruff, mypy), Go, Rust
(cargo workspaces), JVM (Gradle and Maven per module) and .NET. The DEVELOPER's `### Checks` section names it.

### `running-the-app` and `mobile-testing`

The QA prepares its own environment with them: `running-the-app` brings up local services with migrations and seeds,
points the application and its clients at them, rebuilding what reads a setting at build time, shapes the state a test
needs in local data or, when data cannot reach it, in code, and undoes it all at shutdown (tracked files reverted,
`git status` as found, kept local data listed); `mobile-testing` adds how a device reaches the host, with `adb reverse`
for an Android emulator. Nothing either skill changes is ever committed.

### The design skills

The craft of interface design, dense with numbers, rules and checklists, each description opening with when to read it.
The UX/UI designer's prompt names which one to read for which moment; DEVELOPER reads the four it needs to build an
interface from a design.

- `visual-foundations`: type scale and line length, the 4/8 spacing scale, color tokens by role in OKLCH ramps with
  WCAG AA numbers, dark mode designed rather than inverted, radii, elevation, icons and tabular numbers.
- `layout-composition`: one job per screen, summary before detail, grids and optical alignment, density, `gap` over
  margins, the patterns of landing, dashboard, form, list-detail, settings, onboarding and empty slate, and when a card
  earns its border.
- `responsive-mobile`: mobile first, breakpoints versus container queries, touch targets and thumb zones, navigation
  patterns, safe areas, no horizontal page scroll and collapsing toolbars and filters into sheets.
- `interaction-states`: empty, loading, error, success, partial and permission states, forms and validation timing,
  disabled versus read-only, destructive actions confirmed in the page, and undo.
- `accessibility`: semantic HTML and landmarks, keyboard and focus, ARIA only when needed, labels, contrast, reduced
  motion, meaning beyond color, live regions and testing with a keyboard and a screen reader.
- `motion`: purpose, durations and easing, enter and exit asymmetry, no layout shift, reduced motion, and a page
  complete at rest.
- `data-visualization`: the chart from the question, one scale for marks and ticks, palettes, legends and direct
  labels, stat tiles only when the number is the point, and theme-aware chart text.
- `design-systems`: detecting and reusing Tailwind, shadcn, MUI, Chakra or CSS variables, a minimal token set and
  component inventory when none exists, naming, and recording the decisions in `ux_design`.
- `mockups`: ASCII/text wireframes at phone and desktop widths, state matrices, realistic sample data, exact copy and the handoff checklist.
- `ux-writing`: users' names for things, controls that say what happens, errors with cause and fix, plain copy.
- `visual-polish`: the details of professional work, the anti-generic checklist and the final review pass.

### `skill-authoring`

The CEO's guide to writing skills. A skill about how the team works (branching, pull requests, review and test gates)
names every role it governs in `roles`, the CEO included, with a section per role, so that each agent reads its own part
and the CEO's specifications name the skill without retelling it.

## User skills

`FileUserSkillStoreAdapter` (bound to `IUserSkillStorePort`) reads `DATA_DIR/skills/<skill>/SKILL.md` on every call, so
edits apply without a restart.

- The frontmatter needs a `description` and `roles` (comma-separated, `[A, B]` or a `- A` list; folded `>` and `|`
  values are read); `name` defaults to the folder name. A skill without a description or roles is skipped with a warning.
- `write` creates or replaces one, atomically, and tells whether it was created; `delete(name)` removes the folder of
  the skill of that name, whatever the folder is called. Both hold the lock `DATA_DIR/skills/.lock` (`storage` module),
  the delete from finding the skill to removing it, so concurrent writes report one creation.

## `AgentSkillsService` (`IAgentSkillsPort`)

- Merges both sources, a user skill replacing a built-in one of the same name (case-insensitive), roles included, and
  lists for each role the skills whose `roles` name it (`list`). `read(role, name, agentInterface)` reads any skill by
  name for any role, built for the reader and the interface of its session: the CEO can point an agent at a skill of
  another role in a task, and `roles` decides what each agent finds by itself, not what it may read.
- A role with `writesSkills` (the CEO) also lists every skill with its roles (`listAll`) and writes user skills
  (`write`). A channel acting for the user uses `listAll` and `readAny` (built for the first of its `roles`) to
  browse them, and `deleteUserSkill` to remove one for the user.
- `write` validates: a role that writes skills, lowercase kebab-case name up to 64 characters, not a built-in name,
  description up to 1024 characters, content up to 30000, and known roles, stored in their canonical form. A refusal
  comes back as `{ ok: false, error }` with the reason. The CEO learns how in its `skill-authoring` skill.
