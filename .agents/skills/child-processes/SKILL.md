---
name: child-processes
description: >
  Every child process the server starts: the child-processes module, the environment each child gets
  (IChildEnvironmentPort, ChildEnvironmentService: the server's environment over what the user's shell exports, without
  the settings catalog and the variables of the shell that launched it, plus what the child asks for),
  IChildSpawnerPort, the one way to start a child (environment, the user's shell for a command line, process group and
  Windows policy, registration), ManagedProcessRunnerAdapter, the
  IProcessRunnerPort built on it, and the registry that ends every child with its process tree when the server shuts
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
`IChildEnvironmentPort`, `IChildProcessRegistryPort`, `IChildSpawnerPort` and `IProcessRunnerPort`.

## The environment of a child

`IChildEnvironmentPort.build({ settings?, defaults?, variables?, cwd? })` (`ChildEnvironmentService`) returns the
environment of one child:

1. `IUserShellPort.environment()` (the `paths` module, see the `host-supervisor` skill): the server's `process.env`
   over what the user's login shell exports (`NVM_DIR`, `JAVA_HOME`, `ANDROID_HOME`, which an app opened from the
   Finder or a launcher lacks), without every variable of `SETTINGS_CATALOG` (the `env` of each setting, secrets and
   everything else the server reads for itself) and without `PWD`, `OLDPWD`, `INIT_CWD`, `PROJECT_CWD` and the `npm_*`
   variables that the shell and the package manager that started the server exported, nor `FORCE_COLOR`, which
   `pnpm dev` sets for the server's own output (a child's output reaches the server through a pipe). A secret or a
   setting added to the catalog is held back with no further step.
2. `settings`: the catalog settings the child needs, passed under the name of their variable, with the value the
   server started with (`IRuntimeSettingsPort.started`). An empty value and a secret are never passed.
3. `cwd` becomes `PWD`.
4. `defaults` give way to a variable of the server's environment; `variables` win over everything.

This is the only place that builds the environment of a child, and it reads `process.env` only through `IUserShellPort`. Read `process.env` nowhere else in the server for a
catalog key, and never hand `process.env` to `spawn` or `execFile`.

## Starting a child

`IChildSpawnerPort.spawn(command, args, options?)` (`ChildSpawnerService`) is the one way the server starts a process
it keeps. It owns every platform decision (`utils/platform.util.ts`, `isWindows()`, is also what the registry asks):

1. The environment comes from `IChildEnvironmentPort` (`cwd`, `settings`, `defaults`, and `env` as `variables`).
2. A child leads a process group of its own (`detached`) on POSIX, except one that inherits the terminal (a detached
   child leaves the foreground group of the terminal and is stopped when it reads it); `options.detached` overrides.
   Windows has no group.
3. Windows spawns through `cross-spawn`, so an npm `.cmd` shim runs with its arguments quoted for `cmd.exe`.
4. The child is registered with `IChildProcessRegistryPort` with `leadsGroup` as decided. No caller passes it.

`shell: true` runs `command` as a command line of the shell (the dev, set-up and workspace commands, which are written
by the user or discovered in the project and are not always pnpm); `signal` passes through, and `timeout` ends the child
with its tree through `IChildProcessRegistryPort.terminate` (the shell below does not exec the last command, so a
signal to the shell alone would leave it running). Off Windows,
when `IUserShellPort.commandShell()` has the user's shell (zsh or bash), the line runs there as in their terminal:
`<shell> -c '. "$1"; eval "$2"' arc <snapshot> <line>` loads the snapshot of their functions and aliases (version
managers such as nvm are functions) and `eval` parses the line after it, since zsh parses a `-c` script whole and
expands an alias only while parsing. Without one (Windows, another shell, a failed read) the platform's shell runs it.

## Running a command

`IProcessRunnerPort` (`ManagedProcessRunnerAdapter`) is the port the other modules start their CLIs and commands with:

- `spawn(command, args, options?)` hands the options to `IChildSpawnerPort.spawn` and returns the child.
- `run(command, args, { cwd?, signal? })` pipes stdout and stderr into one `output` and resolves with
  `{ exitCode, output }` when the child closes (`1` for a `null` code); an `error` the child emits resolves with `exitCode` `1` and
  its message after the output.
- `runInteractive(command, args)` inherits the terminal and resolves with the exit code (`0` for `null`, `1` on error).

Sites: `ManagedProcessRunnerAdapter` (`run` and `runInteractive` start their process through `spawn`, so the agent CLIs, the login processes, the version and login-state probes, the speech tools and
the `/shell` command, the requirement probes and `git init` of a new project all get it), `ShellPreviewProcessAdapter` (dev server, `stop` calls `terminate`),
`ShellProjectSetupAdapter` (set-up command) and `NodeWorkspaceCommandAdapter` (git and shell commands of the workspace;
its timeout and output limit call `terminate`, so a command that outlives them ends with its tree).

## The server owns its children

`IChildProcessRegistryPort` (`ChildProcessRegistryService`) tracks every child until it emits `close`:

- `register(child, { leadsGroup? })`: called by the spawner, and by an `execFile` caller for a child without a group.
- `terminate(child)` ends the child and its whole tree and resolves once the child closed and every descendant is gone.
  The descendants are read from `ps -A -o pid=,ppid=,stat=,lstart=` before the first signal, each with its start time.
  `SIGTERM` goes to `-pid` for a group leader (else `pid`) and to each descendant; the registry polls every 100 ms
  with signal 0 and reads the table again once a second at most (`ps` blocks the event loop). After
  the 3 s grace period `SIGKILL` goes to what is left, the descendants that appeared since included, so a dev server or a
  bundler that traps `SIGTERM` does not outlive the server. A pid whose start time changed (reused by another process)
  and a zombie count as gone and are never signalled. A table `ps` cannot print is logged (`child_process_table_unreadable`)
  and the child alone is ended. After the kill it waits one more grace period, then logs `child_process_survived_kill`.
  On Windows it runs `taskkill /T /F /PID` while the child is alive and waits for its close. A child that is not
  registered, already closed or never started resolves at once.
- `onApplicationShutdown` (after every `onModuleDestroy`, so the owners of the children stopped theirs first) terminates
  every registered child, and keeps the `process.once('exit')` backstop (hooked by `onModuleInit`, `SIGKILL` sent
  synchronously) until every termination is done, for a server that dies without its shutdown hooks. The desktop app's own process tree kill stays as a fallback.

## Testing

- `testing/stub-child-process-registry.ts`: `StubChildProcessRegistry` records `registered` and `terminated`;
  `terminate` resolves when the spec emits `close` on the child.
- `testing/stub-child-spawner.ts`: `StubChildSpawner` records `spawned` (command, args, options) and hands back a fake
  child (`last`) the spec drives by emitting `stdout`, `stderr`, `error` and `close`.
- `testing/stub-child-environment.ts`: `StubChildEnvironment` returns a fixed base, `defaults`, `PWD` and `variables`,
  and records the `requests`, so a spec never depends on the machine's environment.
- `testing/stub-process-runner.port.ts`: `StubProcessRunner` records `runs` and `spawns`, answers `run` with
  `runResult`, fails `spawn` with `spawnError`, and hands back a `FakeRunnerProcess` (`processes`,
  `testing/fake-runner-process.ts`) the spec drives with `print` and `exit` and whose stdin it reads in `written`.

## Checklist

- [ ] A new process is started through `IProcessRunnerPort` or `IChildSpawnerPort`. Only `execFile` of a short command
  builds its `env` with `IChildEnvironmentPort` and registers the child itself. No `process.platform` check for groups.
- [ ] A variable a child reads from a setting is listed in `settings`, never copied from `process.env`.
