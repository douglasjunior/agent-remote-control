---
name: preview
description: >
  Live preview of a project: the preview module (PreviewSessionsService, the IPreviewProcessPort and IPreviewNetworkPort
  adapters, the start, get and stop use cases), the dev command it runs, readiness polling, the one preview per folder,
  stopping on request, on idle and on shutdown, the preview.* commands and events of the web channel, and the web
  preview panel with its iframe. Use when working with the dev server of a project, its port, the preview panel, or when
  a task folder needs a preview of its own.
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
- The preview URL is loopback, so only a page opened from this machine can show it (see the web app below).

## Web app

- `PreviewPanel` (`components/preview/`) sits between the chat and the squad panel of a conversation, toggled by a
  "Show preview" button of the conversation header (not on narrow screens) and remembered under `arc.previewPanelOpen`.
  The project is picked among the `projects.list` of the board and remembered per browser (`arc.previewProject`); the
  panel is fixed between 320 and 640 px (`clamp(320px, 38vw, 640px)`).
- `usePreview(project, active)` sends `preview.get` when the panel opens, whenever the project or the connection changes
  and every minute (`PREVIEW_POLL_MS`), keeps the last `preview.state` of each project, and takes a `preview.refused` of
  its project as `refusal` until the next state arrives.
- Running: an iframe of the URL with `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"` (the dev server
  is another origin by port, so it cannot reach the app), a reload button (the iframe is remounted), an "Open preview in
  a new tab" link and "Stop preview". Starting shows a spinner and "Stop preview". Stopped and failed show the "Dev
  command" field, prefilled with the project's command, with its `{port}` hint, and "Start preview", which sends the
  command only when the user changed it; failed also shows the error and the last log lines.
- `isLocalPage()` is true on `localhost`, `127.0.0.1` and `[::1]`. Over WebRTC or the TURN relay (the `p2p` build), or on a
  page opened from another address, the panel says "Preview is available on this computer; remote preview comes later."
  and sends nothing. The local web app sets no Content-Security-Policy, so no `frame-src` is needed there.
