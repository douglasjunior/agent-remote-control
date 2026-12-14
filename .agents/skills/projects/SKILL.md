---
name: projects
description: >
  Projects created from a template and how each project runs its previews: the projects module
  (CreateProjectFromTemplateUseCase, the templates under packages/server/templates, git init with a first commit, the
  project preview store with the setup steps and services the preview runs, ProjectPreview, projectPreviewSchema,
  startOrder), created when the CEO asks for it with its `project_create` tool. Use when adding a template, changing how
  a project is created, or reading or validating the preview of a project.
---

# Projects

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: the templates, the creation steps, the project preview,
> its validation or store, or the `projects.list` broadcast. A refactor that keeps the described behaviour leaves it alone.

`packages/server/src/modules/projects/` makes project folders in `WORKSPACE_DIR` from the templates in
`packages/server/templates/<folder>`. A project is a direct subfolder of the workspace, the name every other module
uses for it (`projects.list`, an artifact's `projectName`).

## Templates

- `PROJECT_TEMPLATES` (`constants/project-templates.constant.ts`) is keyed by `PROJECT_TEMPLATE_IDS` of the protocol
  (`project.ts`) and gives each template its `folder`, `preview` (a `ProjectPreview`) and `description`. `web-app`
  records the setup step `install` (`pnpm install --frozen-lockfile`) and the web service `web` (`pnpm dev -- --host 127.0.0.1 --port
  {port} --strictPort`, built with `pnpm build` into `dist`), describes its Vite/React/Tailwind/shadcn/Vitest skeleton, loads React Grab from `src/main.tsx` in development only, and ignores `node_modules`, `dist`, `*.tsbuildinfo`, `.DS_Store`, `Thumbs.db`, `.vitest` and `coverage` (what the template's tests write) in `.gitignore`.
- `LocalProjectTemplatesAdapter` (`IProjectTemplatesPort`) resolves `packages/server/templates` four levels above
  itself, which is the same place from `src/` and from the built `dist/`, where the Docker image copies the
  templates beside `dist`. It copies without `node_modules`, `dist`, `.git` and `*.tsbuildinfo`, and refuses a file that
  already exists.
- A template carries its own `AGENTS.md`, which the agents of the project read: the commands, the preview and where code
  goes. A new template is a folder, an entry in both lists, a label in the web dialog and a line here.

## Creation

`CreateProjectFromTemplateUseCase.execute({ template, name, runSetup? })`:

1. The folder name is `projectSlug(name)` (lower case, accents removed, anything else a single dash); a name with no
   letter or number, or a folder that `listProjectFolders` already shows, is refused.
   A machine without a `git` that runs (`IGitAvailabilityPort` of the requirements module, the same check as the requirements
   of Settings › General) is refused with `project.gitMissing` before anything is copied.
2. The template is copied (`IProjectTemplatesPort`). A copy that fails leaves the folder alone, since it may be the
   user's.
3. `IProjectRepositoryPort` (`GitProjectRepositoryAdapter`) runs `git init --initial-branch=main`, gives the repository a
   local identity (`Agent Remote Control`, an `.invalid` address) only for the `user.name` or `user.email` git does not
   already have, and commits everything once with `commit.gpgsign` off, running git through `IProcessRunnerPort`. The
   commit or the preview write failing removes the folder.
4. The template's preview is recorded (`IProjectPreviewPort.save`).
5. When `runSetup` is not `false` (`true` by default), `IProjectSetupPort` (`ShellProjectSetupAdapter`) runs the setup steps in order, each through a shell in its directory through `IChildSpawnerPort` (a shutdown ends it with everything it started), with `CI=true`
   and a 10 minute limit. The first failure stops there and does not remove the project: the result is `{ ok: true,
   project, setupError }` with `<step>: <end of the output>`, and the preview stays recorded to run the steps again.

The result is `{ ok: true, project, setupError? }` or `{ ok: false, error }`; nothing throws.

## Project preview

`ProjectPreview` (`models/project-preview.model.ts`) is how a project runs its previews: `setup`, the steps
(`PreviewSetupStep { name, command, directory }`) that run in order, each to its end, and `services` (`PreviewService {
name, command, directory, web, dependsOn, cleanupCommand, prepareCommand, buildCommand, outputDir }`), each a process that runs in the
foreground while the preview lives. `directory` is relative to the project folder (`null` for the folder itself);
`outputDir` is relative to the service's directory (`.` for the directory itself, `dist` when `null`). The `preview`
skill runs it.

- `projectPreviewSchema` (`utils/project-preview.util.ts`) is what an agent's recording must pass and what the store
  holds: at most `MAX_SETUP_STEPS` steps and 1 to `MAX_PREVIEW_SERVICES` services (8 each); names of lower case letters,
  digits and dashes starting with a letter, unique among steps and among services; folders inside the project (no
  absolute path, no `..`, posix and Windows alike); dependencies that are services and form no cycle; a `web` service
  whose command takes `{port}` (`OWN_PORT_TOKEN`); a
  `cleanupCommand` (run by a dev preview before every start, before the dependencies are awaited) with no port at all; a
  `prepareCommand` (run by a dev preview once the dependencies are ready, before `command`) with no `{port}`; a build only for a `web` service, with no `{port}` or `{port:<name>}` (a build runs alone, with no port); and `{port:<name>}`, in the command or the prepare command, only for a direct dependency that takes `{port}`. Every broken
  rule is an issue of its own, so an agent reads them all at once.
- `startOrder(preview, name)` is the service and what it needs, each after its dependencies; `webServices(preview)` the
  services a person can open; `usesOwnPort` and `portReferences` read a command.
- `IProjectPreviewPort` (`SqliteProjectPreviewAdapter`) keeps it by folder name in `project_preview` (`project`, the
  preview as JSON) and the ports its services had last in `project_preview_port` (`project`, `service`, `port`):
  `update(project, decide)` (reads the preview, `null` when none, and acts on the `ProjectPreviewDecision { save?,
  result }` that `decide` makes of it in one `SqliteTransactionService.run`: writes `save`, if any, and resolves with
  `result`; a decision without `save` tells nobody; `save` is an `update` that saves a given preview),
  `get(project)` (`null` when none is recorded, or when the stored JSON no longer reads as a preview, which is logged;
  a field outside the schema is dropped),
  `save(project, preview)` (replaces it and drops the ports of services it no longer has, in one
  `SqliteTransactionService.run`, then calls the `onChange` listeners), `ports(project)` and `savePort(project, service,
  port)` (no listener hears a port).
- Agents with `projects.setPreview` (`project_set_preview`, the Tech Lead), templates and the person record a preview:
  the agent the whole preview (`RecordProjectPreviewUseCase`), the person only the commands
  (`EditPreviewCommandsUseCase`). Both write at the revision the writer read, so neither overwrites a change it has not
  seen.
- Each broken rule of `projectPreviewSchema` (`utils/project-preview.util.ts`), a blank or too long command included,
  is a custom issue with the path of its field (`services.1.command`) and, in its params, the code of its message
  (`projectPreview.*` of the protocol's `PROJECT_MESSAGES`); a built-in rule (a malformed name) keeps its English reason
  alone. `utils/project-preview-write.util.ts`: `previewIssues(error)` answers them as the protocol's
  `ProjectPreviewIssue { path, reason, code?, params? }`, which agents read too, prefixed by the path;
  `previewRevision(preview)` is the first 16 hex digits of the sha256 of its JSON, fields in name order: the version a
  writer read, which needs no column of its own; `writeAtRevision(current, revision, candidate)` is the decision both
  writes make: a `current` no longer at `revision` (`null`: none recorded) or no candidate is a `conflict` with what
  `current` holds, a candidate that breaks a rule is `invalid` with every issue, and a valid one is saved.
- Both writes answer a `ProjectPreviewWrite` (`models/project-preview-write.model.ts`): `saved { preview, revision }`,
  `invalid { issues }`, `conflict { preview, revision }` (both `null` when none is recorded) or `refused` with a
  `Failure` (`preview.unknownProject`). `ReadProjectPreviewUseCase.execute(project)` answers the recorded preview and
  its revision (`null` both while none is recorded) or `preview.unknownProject`.
  `RecordProjectPreviewUseCase.execute({ project, preview, revision })` saves the preview an agent wrote over the one
  it read (`revision` `null` when none was). `EditPreviewCommandsUseCase.execute({ project, revision, commands })`
  saves the commands a person edited (`PreviewCommands` of the protocol: each setup step's `command`, each service's
  `command`, `cleanupCommand`, `prepareCommand` and `buildCommand`, in order, by name; a blank cleanup, preparation or
  build is none) and keeps
  every other field; other steps or services than the recorded ones are a conflict. Each runs in one
  `IProjectPreviewPort.update`, so nothing is written between the read and the write, and a save notifies the
  `onChange` listeners, which stop the project's running previews.
- The module exports `IProjectPreviewPort`, `CreateProjectFromTemplateUseCase` and the
  three preview use cases, so the
  preview, orchestrator and web modules import `ProjectsModule`.

## Web channel and web app

- The person asks the CEO for a project (for example "create a web app") and the CEO creates it from a template with its `project_create` tool; the first-run wizard suggests that request.
- `WebProjectsService` broadcasts `projects.list` to every connection whenever the project folders of the workspace change
  (`IProjectFoldersChangeNotifierPort` of the workspace module, `ProjectFoldersWatchService`: it watches the entries of the
  workspace directory through `IFolderWatchPort.watchEntries` from before its first listing, lists the project folders
  again after each burst of changes, one listing at a time, and tells the list whenever it differs from the last one;
  `watchEntries` answers `null` for a path that is not a directory it can watch, renews its watch on the directory the
  path holds after each burst (a directory deleted and made again may reuse the inode of the one it replaced, whose watch
  hears nothing more), and calls `onLost` once when the path stops being a directory or its watcher fails; the service
  then makes it again, watches it anew and lists again, and tries a directory it cannot watch again after
  `WATCH_RETRY_FIRST_MS`, doubling up to `WATCH_RETRY_MAX_MS`, warning once per run of failures, until it is destroyed;
  a failure is logged and never stops the server). A replacement is noticed through an event in the watched directory,
  so a symlinked workspace path pointed elsewhere goes unnoticed until a restart. A project created from a template, cloned by an agent or moved in by the user reaches open pages
  the same way.
