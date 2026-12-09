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
(`IUserPathPort`) and `StorageModule` (`IFileSystemPort`), and exports `IGitAvailabilityPort`,
`CheckRequirementsUseCase` and `InstallRequirementUseCase`. The projects module imports it for git; the web module
serves the use cases.

- `RequirementCatalogService` holds what this system offers, from the tables of `constants/requirements.constant.ts`:
  `platform()` (the machine's; specs use `StubRequirementCatalog`), `installers()` (`REQUIREMENT_INSTALLERS`: name,
  command and arguments), `gitProbe()` (`GIT_PROBES`), `gitHint()` (`GIT_HINTS`), `nodeMissingHint()`,
  `nodeNotRunningHint()`, `nodeOutdatedHint(version)` (the manager of `NODE_VERSION_MANAGERS`: nvm-windows on Windows,
  nvm elsewhere) and `pnpmHint()`. A platform is added in these tables alone.
- `IGitAvailabilityPort.isAvailable()` (`PathGitAvailabilityAdapter`): a `git` on the `PATH`
  (`IFileSystemPort.isInPath`) and, where `gitProbe()` names a command, that command exiting 0 within 10 s. macOS
  ships `/usr/bin/git` as a stub that opens the Command Line Tools installer until they are there, so `xcode-select -p`
  must succeed; the stub itself is never run. It reads the `PATH` as it is. `CreateProjectFromTemplateUseCase` refuses
  with `project.gitMissing` when it is false, before copying anything.
- `CheckRequirementsUseCase.execute({ refresh, onServerMachine })` awaits `IUserPathPort.refresh()` (or `settled()`),
  then reports `git` (`IGitAvailabilityPort`; `requirement.gitWithXcode`, `requirement.gitForWindows`,
  `requirement.gitWithPackageManager`), `node` (`node --version` through `IProcessRunnerPort`, 10 s, reported as
  `version`; `NODE_MINIMUM_MAJOR` (24) or newer is ok; `requirement.nodeDownload` when missing,
  `requirement.nodeNotRunning` when it does not run or prints no version, `requirement.nodeOutdated` when older) and
  `pnpm` (on the `PATH`; `requirement.pnpmInstall`), and the installers of the platform while `git` is missing.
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
