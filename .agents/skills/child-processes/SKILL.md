---
name: child-processes
description: >
  Every child process the server starts: the child-processes module, the environment each child gets
  (IChildEnvironmentPort, ChildEnvironmentService: the server's environment without the settings catalog and the
  variables of the shell that launched it, plus what the child asks for), and ManagedProcessRunnerAdapter, the
  IProcessRunnerPort that applies it, and the registry that ends every child with its process tree when the server shuts
  down (IChildProcessRegistryPort). Use when starting a process (spawn, execFile, a shell command), when a child needs
  a variable or a setting, or when a new secret or setting is added to the catalog.
---

# Child processes

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: what the environment of a child holds, the options of
> `IChildEnvironmentPort`, which sites start processes, how each one gets its environment and registers its child, and
> how the registry ends them.

`packages/server/src/modules/child-processes/` owns what every child process of the server receives and what becomes of
it when the server stops. A module that starts a process imports `ChildProcessesModule`, which exports
`IChildEnvironmentPort` and `IChildProcessRegistryPort`.

## The environment of a child

`IChildEnvironmentPort.build({ settings?, defaults?, variables?, cwd? })` (`ChildEnvironmentService`) returns the
environment of one child:

1. The server's `process.env`, without every variable of `SETTINGS_CATALOG` (the `env` of each setting, secrets and
   everything else the server reads for itself) and without `PWD`, `OLDPWD`, `INIT_CWD`, `PROJECT_CWD` and the `npm_*`
   variables that the shell and the package manager that started the server exported. A secret or a setting added to
   the catalog is held back with no further step.
2. `settings`: the catalog settings the child needs, passed under the name of their variable, with the value the
   server started with (`IRuntimeSettingsPort.started`). An empty value and a secret are never passed.
3. `cwd` becomes `PWD`.
4. `defaults` give way to a variable of the server's environment; `variables` win over everything.

This is the only place that copies `process.env` for a child. Read `process.env` nowhere else in the server for a
catalog key, and never hand `process.env` to `spawn` or `execFile`.

## Where it applies

- `ManagedProcessRunnerAdapter` (`agent` module, the `IProcessRunnerPort`) extends `NodeProcessRunnerAdapter` and builds
  the environment in `spawn` from `ProcessSpawnOptions` (`cwd`, `settings`, `defaults`, and `env` as `variables`).
  `run` and `runInteractive` start their process through `spawn`, so the agent CLIs, the login processes, the version
  and login-state probes, the speech tools and the `/shell` command all get it.
- `ShellPreviewProcessAdapter` (dev server), `ShellProjectSetupAdapter` (set-up command), `NodeWorkspaceCommandAdapter`
  (git and shell commands of the workspace) and `GitProjectRepositoryAdapter` (`git init`) inject the port and pass
  `build({ cwd, variables })` as the `env` of the process they start.

## The server owns its children

`IChildProcessRegistryPort` (`ChildProcessRegistryService`) tracks every child until it emits `close`:

- `register(child, { leadsGroup? })`: a child spawned `detached` on POSIX leads its process group (`leadsGroup: true`). `ManagedProcessRunnerAdapter.spawn` starts every child detached on POSIX and registers it as a group leader, except one that inherits the terminal (`runInteractive`: a detached child leaves the terminal's foreground group and is stopped when it reads it); `options.detached` overrides. `NodeProcessRunnerAdapter` forwards `detached` off Windows only.
- `terminate(child)` ends the child and its whole tree and resolves once the child closed and every descendant is gone.
  The descendants are read from `ps -A -o pid=,ppid=,stat=,lstart=` before the first signal, each with its start time.
  `SIGTERM` goes to `-pid` for a group leader (else `pid`) and to each descendant; the registry polls every 100 ms. After
  the 3 s grace period `SIGKILL` goes to what is left, the descendants that appeared since included, so a dev server or a
  bundler that traps `SIGTERM` does not outlive the server. A pid whose start time changed (reused by another process)
  and a zombie count as gone and are never signalled. A table `ps` cannot print is logged (`child_process_table_unreadable`)
  and the child alone is ended. After the kill it waits one more grace period, then logs `child_process_survived_kill`.
  On Windows it runs `taskkill /T /F /PID` while the child is alive and waits for its close. A child that is not
  registered, already closed or never started resolves at once.
- `onApplicationShutdown` (after every `onModuleDestroy`, so the owners of the children stopped theirs first) terminates
  every registered child, and keeps the `process.once('exit')` backstop (hooked by `onModuleInit`, `SIGKILL` sent
  synchronously) until every termination is done, for a server that dies without its shutdown hooks. The desktop app's own process tree kill stays as a fallback.

Sites: `ManagedProcessRunnerAdapter` (every `spawn`, so the ACP subprocesses, the `codex app-server` probe, the logins, the
probes, the speech tools and `/shell`), `ShellPreviewProcessAdapter` (group leader, `stop` calls `terminate`),
`ShellProjectSetupAdapter` (group leader), `NodeWorkspaceCommandAdapter` (group leader; its timeout and output limit call
`terminate`, so a command that outlives them ends with its tree) and `GitProjectRepositoryAdapter`.

## Testing

- `testing/stub-child-process-registry.ts`: `StubChildProcessRegistry` records `registered` and `terminated`;
  `terminate` resolves when the spec emits `close` on the child.
- `testing/stub-child-environment.ts`: `StubChildEnvironment` returns a fixed base, `defaults`, `PWD` and `variables`,
  and records the `requests`, so a spec never depends on the machine's environment.

## Checklist

- [ ] A new process is started through `IProcessRunnerPort`, or with an `env` built by `IChildEnvironmentPort` and its child
  registered with `IChildProcessRegistryPort` (`detached` on POSIX when it runs a shell, so `leadsGroup` holds).
- [ ] A variable a child reads from a setting is listed in `settings`, never copied from `process.env`.
