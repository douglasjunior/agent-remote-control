---
name: requirements
description: >
  The tools of the server's machine that the projects use (Git, Node.js, pnpm): the requirements module,
  IGitAvailabilityPort, RequirementCatalogService and its per-platform tables, CheckRequirementsUseCase and
  InstallRequirementUseCase, served as requirements.* to the first run and Settings › General. Use when checking or
  installing a machine tool, adding a platform or hint, or when a module needs to know whether git runs.
---

# Requirements

> **Maintaining this skill**
>
> Update this document when a requirement, a probe, a hint, an installer or the contract of a port or use case of the
> module changes.

ARC runs without these tools; the projects need them. The desktop app's own Node.js runs only the server and the ACP
bridges and is on no `PATH`, so every tool here is the machine's.

## The module

`RequirementsModule` (`modules/requirements/`) imports `ChildProcessesModule` (`IProcessRunnerPort`), `PathsModule`
(`IUserShellPort`) and `StorageModule` (`IFileSystemPort`), and exports `IGitAvailabilityPort`,
`CheckRequirementsUseCase` and `InstallRequirementUseCase`. The projects and workspace modules import it for git; the
web module serves the use cases.

- `RequirementCatalogService` holds what this system offers, from the tables of `constants/requirements.constant.ts`:
  `platform()` (the machine's; specs use `StubRequirementCatalog`), `installers()` (`REQUIREMENT_INSTALLERS`: name,
  command and arguments), `gitStub()` (`GIT_STUBS`), `gitHint()` (`GIT_HINTS`), `nodeMissingHint()`,
  `nodeNotRunningHint()`, `nodeOutdatedHint(version)` (the manager of `NODE_VERSION_MANAGERS`: nvm-windows on Windows,
  nvm elsewhere), `pnpmMissingHint()` (`PNPM_MISSING_HINTS`: `npm install -g pnpm` on Windows, where npm installs for
  the user, and pnpm's standalone installer elsewhere, where `npm install -g` needs an administrator for the official
  Node.js installer and the system packages), `pnpmNotRunningHint()` and `pnpmOutdatedHint(version)`. A platform is
  added in these tables alone.
- `IGitAvailabilityPort.isAvailable()` (`PathGitAvailabilityAdapter`) awaits `IUserShellPort.settled()` and resolves
  `git` on the merged `PATH` (`IFileSystemPort.resolveInPath`). A `git` counts as it is, unless it is the platform's
  stub (`gitStub()`): macOS ships `/usr/bin/git`, which opens the Command Line Tools installer until they are there,
  so then `xcode-select -p` must exit 0 within 10 s and the stub itself is never run; Homebrew's `git` counts without
  them. `CreateProjectFromTemplateUseCase` refuses with `project.gitMissing` before copying anything,
  `GitProjectAdapter.inspect` answers `{ kind: 'git_missing' }` (a direct change says so) and `GitTaskFoldersAdapter`
  refuses a task folder and keeps one that exists, all without running git.
- `CheckRequirementsUseCase.execute({ refresh, onServerMachine })` awaits `IUserShellPort.refresh()` (or `settled()`),
  then reports `git` (`IGitAvailabilityPort`; `requirement.gitWithXcode`, `requirement.gitForWindows`,
  `requirement.gitWithPackageManager`), and `node` and `pnpm` the same way: missing from the `PATH`
  (`requirement.nodeDownload`, the pnpm install hint), `<tool> --version` not exiting 0 or printing no version within
  10 s (`requirement.nodeNotRunning`, `requirement.pnpmNotRunning`), older than `NODE_MINIMUM_MAJOR` (24, the
  `engines.node` of every template, which a spec checks) or `PNPM_MINIMUM_MAJOR` (10, the first pnpm that switches by
  itself to the `packageManager` a template pins) (`requirement.nodeOutdated`, `requirement.pnpmOutdated`, which points to the install page, since how pnpm
  updates depends on how it was installed), else ok with `version`. `--version` runs in the system's temporary folder,
  so no project's pinned version answers for the machine, and the version is read as a line of its own, since a shim
  may print notes around it (Corepack's download notice). It offers the installers of the platform while `git` is missing.
- `InstallRequirementUseCase.execute(name, { onServerMachine })` runs the installer of that name through
  `IProcessRunnerPort` (`xcode-select --install` on macOS) and refuses with `requirement.unavailable` a name the
  platform has none for. An installer opens its window on the server's machine, so for a requester not on it
  (`RequirementRequester.onServerMachine` false) the check offers none and the install refuses with
  `requirement.notOnThisMachine`.

The web channel serves both as `requirements.*`; the web app shows them in the first run and in Settings › General
(`MachineRequirements`).

## Prescriptive Rules

- A platform difference is a table entry of `requirements.constant.ts`, read through `RequirementCatalogService`;
  no `process.platform` check elsewhere in the module.
- A module that needs to know whether git runs depends on `IGitAvailabilityPort`, never on `isInPath('git')`.
- A tool is checked by running it when its presence alone can lie (a stub, a version manager with no version).
- Every hint is a coded message of `protocol/src/messages/requirement-messages.ts`, translated by
  `web-app/src/i18n/server-messages/requirement.ts` in the three locales.
