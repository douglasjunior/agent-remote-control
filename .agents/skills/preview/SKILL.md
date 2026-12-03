---
name: preview
description: >
  Live preview of a project: the preview module (PreviewSessionsService, the IPreviewProcessPort and IPreviewNetworkPort
  adapters, the start, get and stop use cases), the dev command it runs, readiness polling, the one preview per folder,
  stopping on request, on idle and on shutdown, and the preview.* commands and events of the web channel. Use when
  working with the dev server of a project, its port, or when a task folder needs a preview of its own.
---

# Preview

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: how the dev server starts or stops, the states, the
> commands and events, the idle rule or the panel. A refactor that keeps the described behaviour leaves it alone.

`packages/server/src/modules/preview/` runs the dev server of a folder on this machine so the web app can show it in
a browser beside the chat. The preview works on any folder: a project folder today, a task folder of a project when the
worktree work calls it with `folder`.

## Starting

- `StartPreviewUseCase.execute({ project, folder?, command? })` resolves the project through `PreviewTargetService`
  (`IWorkspacePort.listProjectFolders`, an unknown project is refused), saves `command` as the project's `devCommand`
  when one is given, and starts it. `folder` defaults to the project folder.
- A project runs only the dev command it has (`IProjectSettingsPort`, see the `projects` skill): a template's, or one the
  user typed. Without one the use case refuses with "This project has no dev command yet": the server never guesses a
  package manager from the files of a project.
- `{port}` in the command is replaced by the port picked; `HOST=127.0.0.1`, `PORT`, `BROWSER=none` and `NO_COLOR` are set
  too. The web app template passes `--host 127.0.0.1 --port {port} --strictPort`.
- The dev server is reached only on `127.0.0.1` (`PREVIEW_HOST`): a command that binds another interface is not
  probed and times out.

## States (`PreviewSessionsService`)

- One session per folder. `start` while one is `starting` or `running` returns it; after `failed` or `stopped` it starts
  a new process. The port comes from `IPreviewNetworkPort.findFreePort` (an ephemeral port on loopback).
- `starting`: the process runs and the port is probed every 500 ms (`isListening`, a TCP connect) for up to 60 s.
- `running`: the port answers; `url` is `http://127.0.0.1:<port>`.
- `failed`: the process ended before or after it answered (`The dev server stopped with exit code N`), the port never
  answered in 60 s (the process is stopped), or no port could be found. `error` and the last 20 output lines (`logs`,
  ANSI sequences removed, 30 kept) travel with it.
- `stopped`: no session. `stop(folder, project)` ends the process, removes the session and publishes `stopped`; the exit
  that follows is not reported as a failure.
- `onChange(listener)` hears every change of every preview; a throwing listener is logged and the others still run.

## Stopping

- On request (`StopPreviewUseCase`), when `PREVIEW_IDLE_TIMEOUT_MS` (a live setting, default 30 minutes, `0` never) passes
  since the preview started running or since `GetPreviewUseCase` last asked (the web panel asks every minute while it
  is open), and when the server shuts down (`onModuleDestroy`).
- `ShellPreviewProcessAdapter` (`IPreviewProcessPort`) runs the command through a shell as the leader of its own process
  group (`detached`), so `SIGTERM` to the negative pid reaches the package manager and the bundler under it, then
  `SIGKILL` after 5 s. A `process.once('exit')` handler sends `SIGKILL` to the group when the server dies without
  running its shutdown hooks. Without process groups (Windows) it signals the child only.

## Web channel

- Commands: `preview.get { project }`, `preview.start { project, command? }`, `preview.stop { project }`. They answer the
  requester with `preview.state` or, for an unknown project or a missing dev command, `preview.refused { project, reason }`.
  `WebPreviewService` also broadcasts `preview.state { project, status, url?, error?, logs?, devCommand }` to every
  connection on each change, so a second browser and the idle stop stay in sync. `preview.start` and `preview.stop`
  are logged by type, the command text never.
- The preview URL is loopback, so only a page opened from this machine can show it.
