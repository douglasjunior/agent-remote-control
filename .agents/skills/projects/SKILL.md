---
name: projects
description: >
  Projects created from a template: the projects module (CreateProjectFromTemplateUseCase, the templates under
  packages/server/templates, git init with a first commit, the project settings store with the setup and dev commands that
  the preview and the task folders read) and the project.create command with its web dialog. Use when adding a template,
  changing how a project is created, or reading the setup or dev command of a project.
---

# Projects

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: the templates, the creation steps, the project settings or the
> `project.create` contract. A refactor that keeps the described behaviour leaves it alone.

`packages/server/src/modules/projects/` makes project folders in `WORKSPACE_DIR` from the templates in
`packages/server/templates/<folder>`. A project is a direct subfolder of the workspace, the name every other module
uses for it (`projects.list`, an artifact's `projectName`).

## Templates

- `PROJECT_TEMPLATES` (`constants/project-templates.constant.ts`) is keyed by `PROJECT_TEMPLATE_IDS` of the protocol
  (`project.ts`) and gives each template its `folder`, `setupCommand`, `devCommand`, `buildCommand`, `outputDir` and `description`. `web-app` sets
  `pnpm install`, `pnpm dev -- --host 127.0.0.1 --port {port} --strictPort`, `pnpm build` and `dist`, describes its Vite/React/Tailwind/shadcn/Vitest skeleton, loads React Grab from `src/main.tsx` in development only, and ignores `node_modules`, `dist`, `*.tsbuildinfo`, `.DS_Store`, `Thumbs.db`, `.vitest` and `coverage` (what the template's tests write) in `.gitignore`.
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
2. The template is copied (`IProjectTemplatesPort`). A copy that fails leaves the folder alone, since it may be the
   user's.
3. `IProjectRepositoryPort` (`GitProjectRepositoryAdapter`) runs `git init --initial-branch=main`, gives the repository a
   local identity (`Agent Remote Control`, an `.invalid` address) only for the `user.name` or `user.email` git does not
   already have, and commits everything once with `commit.gpgsign` off. The commit or the settings write failing
   removes the folder.
4. The project settings are saved with the template's commands (`workingDir: null`).
5. `IProjectsChangeNotifierPort` (`ProjectsChangeNotifierService`) notifies listeners (`notify()`), so subscribed channels broadcast the updated project list.
6. When `runSetup` is not `false` (`true` by default), `IProjectSetupPort` (`ShellProjectSetupAdapter`) runs the setup command through a shell in the folder as a process group leader registered with `IChildProcessRegistryPort` (a shutdown ends it), with `CI=true`
   and a 10 minute limit. A failure does not remove the project: the result is `{ ok: true, project, setupError }` with the
   end of the output, and the command stays in the settings to run again.

The result is `{ ok: true, project, setupError? }` or `{ ok: false, error }`; nothing throws.

## Project settings

`IProjectSettingsPort` (`SqliteProjectSettingsAdapter`, table `project_settings`: `project`, `setup_command`, `dev_command`,
`build_command`, `output_dir`, `working_dir`, `preview_port`) keeps what the server needs to run a project, by folder name: `get(project)` (every field `null` when unknown), `onCommandsChange(listener)` (called with the project name after a save that changes a command or folder, not its preview port) and
`save(project, change)`, which changes only the fields given in one `SqliteTransactionService.run`.

- `setupCommand` is what the preview runs before starting/building and what a task folder runs to become ready to work in; the task-folder work reads it here, never a
  package manager guessed from a lockfile.
- `devCommand` is what the `preview` skill runs; `{port}` stands for the port it picks. A template or an agent with `setCommands` sets it; the web never does.
- `buildCommand` and `outputDir` are what the bundled preview builds and serves: the folder, relative to `workingDir` (or the project root), that the
  build writes. A template or an agent with `setCommands` sets them.
- `workingDir` is the subfolder inside the project where preview commands run (`null` for the project root); `previewPort` keeps the loopback port allocated for the project folder's dev preview when none was saved yet so restarts reuse the same origin when free.
- The module exports `IProjectSettingsPort`, `IProjectsChangeNotifierPort` and `CreateProjectFromTemplateUseCase`, so the preview, orchestrator, web and worktree work import `ProjectsModule`.

## Web channel and web app

- `project.create { requestId, template, name }` (`WebProjectsService`) answers the requester with
  `project.result { requestId, ok, project | error, setupError? }`. `WebProjectsService` broadcasts `projects.list` on every `IProjectsChangeNotifierPort` notification. The command is logged by type.
- `NewProjectDialog` (`components/projects/`), opened by the "New project" button of the home screen, picks the template
  (radio buttons) and takes the name, shows "Creating…" until the result, keeps the reason under the name when refused,
  and toasts the outcome (a warning with the setup output when `setupError` is set).
