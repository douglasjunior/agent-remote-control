---
name: projects
description: >
  Projects created from a template and how each project runs its previews: the projects module
  (CreateProjectFromTemplateUseCase, the templates under packages/server/templates, git init with a first commit, the
  project preview store with the setup steps and services the preview runs, ProjectPreview, projectPreviewSchema,
  startOrder), the per-service environment variables of a preview (IProjectVariablesPort, the read, save, list-keys and
  add-keys use cases, key and value rules, reserved keys), created when the CEO asks for it with its `project_create`
  tool. Use when adding a template, changing how a project is created, reading or validating the preview of a project, or
  storing, reading or adding its variables.
---

# Projects

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: the templates, the creation steps, the project preview,
> its validation or store, the project variables, or the `projects.list` broadcast. A refactor that keeps the described behaviour leaves it alone.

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
- The module exports `IProjectPreviewPort`, `IProjectVariablesPort`, `CreateProjectFromTemplateUseCase`, the
  three preview use cases and the four variables use cases, so the
  preview, orchestrator and web modules import `ProjectsModule`.

## Project variables

The environment variables of each service of a project's preview, which a person fills in the web app and the `preview`
skill passes to every process of the service. They hold credentials (reCAPTCHA, Firebase or Stripe keys), so an agent
never reads a value.

- Storage: the table `project_service_variable` (`ProjectServiceVariableEntity`, `entities/`): `project`, `service`,
  `key` (`TEXT NOT NULL COLLATE NOCASE`, so a service never holds two keys that differ only by case; a key keeps the
  spelling it was first given) and `value`, primary key `(project, service, key)`. A versioned migration of the `database`
  module creates it. The values are readable in `arc.sqlite`, which only its owner can open (see the `database` skill).
- `IProjectVariablesPort` (`SqliteProjectVariablesAdapter`): `all(project)` (every stored row, hidden services included,
  by service then key ignoring case), `read(project, read)` (one transaction that hands the recorded preview and the
  stored rows to `read` as a `VariablesContext` and returns what it returns, writing and telling nobody), `update(project,
  decide)` (one `SqliteTransactionService.run` that reads `project_preview` and the stored rows, hands both to `decide`
  as a `VariablesContext`, and applies the
  `VariablesDecision { change?, result }`: `change` replaces every row of the services it names; a decision without
  `change` writes and tells nobody) and `onChange(listener)`, which hears the project name and never values. There is no
  cascade from `project_preview`: recording a preview again prunes only its ports.
- Variables belong to (project, service name). Recording the preview again changes neither them nor their revision. A
  service that a recording drops or renames keeps its rows, hidden while no service has that name, and they return when a
  service with that name reappears. No use case deletes a row of a hidden service, and an agent can delete nothing.
- The visible variables are those of the services of the recorded preview, in recorded order, each with its keys in
  `compareVariableKeys` order (ASCII-folded, equal to `NOCASE`) and its values. The revision
  (`variablesRevision`, `utils/project-variables.util.ts`) is the first 16 hex digits of the sha256 of that list, so
  hidden rows never change it.
- The rules live in `packages/protocol/src/project-variables.ts`, shared with the web form: a key matches
  `^[A-Za-z_][A-Za-z0-9_]*$` and has at most 128 characters (`projectVariables.invalidKey`, naming the key); `hasValue` says whether a value is not empty; the reserved keys, compared
  ignoring case, are `PORT`, `HOST`, `BROWSER`, `FORCE_COLOR`, `NO_COLOR`, `PWD` and any key starting with `ARC_`, which
  the children's environment or ARC sets itself (`projectVariables.reservedKey`); keys of a service are unique ignoring
  case (`duplicateKey`); a value is text of at most 16 KiB in UTF-8 bytes (`valueTooLong`), may span lines, and refuses NUL and
  the C0 control characters other than tab, LF and CR (`controlCharacter`); a service holds at most 64 keys
  (`tooManyKeys`); a save command, as sent, is at most 192 KiB, the UTF-8 bytes of the `JSON.stringify` of the whole command
  (`saveTooLarge`). An empty value means no value: the key stays stored and is not passed to the service's processes, so the
  app's own default applies. Form values are literal; port markers stay in commands.
- `ReadProjectVariablesUseCase.execute(project)`: the visible services with keys and values, and the revision.
  `SaveProjectVariablesUseCase.execute({ project, revision, services, commandBytes })` answers `saved { revision }`,
  `invalid { issues }`, `conflict { services, revision }` or `refused`, in one `IProjectVariablesPort.update` (the read and
  list-keys use cases use `read`): an unknown project (`preview.unknownProject`) and a project with no recorded preview
  (`projectVariables.noRecordedPreview`) are refused, by `unknownProjectFailure` and `noRecordedPreviewFailure` of
  `utils/project-variables.util.ts`, which the four use cases share; a revision, or a service set (names and order), that differs from
  the visible one is a `conflict` with the latest; a broken rule is `invalid` with every issue, each with a `code`, and so is a save whose
  `commandBytes` passes the limit (`projectVariables.saveTooLarge`, no field path), checked after the conflict check; a valid
  save replaces only the rows of the visible services, and one identical to what is stored writes and tells nobody.
- `ListVariableKeysUseCase.execute(project)`: per visible service its keys and `hasValue`, never a value, and `missing`
  (a visible key has no value). `AddVariableKeysUseCase.execute({ project, service, keys })` adds the keys a service lacks
  with no value and answers the resulting keys with `hasValue`. A key that exists (ignoring case) changes nothing, and the
  first spelling of a key in one request wins. An unknown project or service (`projectVariables.unknownService`), no
  recorded preview, a key that is invalid or reserved (the first one in request order is reported, with its code and the key, cut to 128 characters), or an
  add that would take the service past 64 keys refuses with a reason and a `code` and adds nothing, all-or-nothing. An add
  of keys that all exist changes nothing and tells nobody; an add that writes a key without a value notifies the `onChange`
  listeners, which the attention marker relies on.
- Agents with `projects.setPreview` reach the last two through the `project_get_variables` and `project_add_variables`
  tools (see the `orchestrator` skill); the web channel calls all four (see the `web-channel` skill).

## Web channel and web app

- The person asks the CEO for a project (for example "create a web app") and the CEO creates it from a template with its `project_create` tool; the first-run wizard suggests that request.
- `WebProjectsService` broadcasts `projects.list` to every connection whenever the project folders of the workspace change
  (`IProjectFoldersChangeNotifierPort` of the workspace module, `ProjectFoldersWatchService`: it watches the entries of the
  workspace directory through `IFolderWatchPort.watchEntries` from before its first listing, lists the project folders
  again after each burst of changes, one listing at a time, and tells the list whenever it differs from the last one;
  `watchEntries` answers `null` for a path that is not a directory it can watch, renews its watch on the directory the
  path holds after each burst (a directory deleted and made again may reuse the inode of the one it replaced, whose watch
  hears nothing more), and calls `onLost` once when the path stops being a directory or its watcher fails; a lost watch
  and a directory that cannot be watched are tried again, until the service is destroyed, by making the directory,
  watching it and listing it after `WATCH_RETRY_FIRST_MS`, doubling up to `WATCH_RETRY_MAX_MS`, warning once per run of
  failures; the delay starts over only after a watch that lived at least `WATCH_RETRY_MAX_MS`, since a watcher can fail
  right after it is armed (macOS `EMFILE` with too many FSEvents clients); a failure is logged and never stops the
  server). A replacement is noticed through an event in the watched directory,
  so a symlinked workspace path pointed elsewhere goes unnoticed until a restart. A project created from a template, cloned by an agent or moved in by the user reaches open pages
  the same way.
