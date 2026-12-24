---
name: child-processes
description: >
  Every child process the server starts: the child-processes module, the environment each child gets
  (IChildEnvironmentPort, ChildEnvironmentService: the server's environment over what the user's shell exports, without
  the settings catalog and the variables of the shell that launched it, plus what the child asks for), the user's
  shell (IUserShellPort: the PATH merged into the process, the variables it exports, the snapshot of its functions and
  aliases, the login-shell and Windows registry reads),
  IChildSpawnerPort, the one way to start a child (environment, the user's shell for a command line, process group and
  Windows policy, registration), ManagedProcessRunnerAdapter, the
  IProcessRunnerPort built on it, and the registry that ends every child with its process tree when the server shuts
  down (IChildProcessRegistryPort). Use when starting a process (spawn, execFile, a shell command), when a child needs
  a variable or a setting, when a new secret or setting is added to the catalog, or when touching how the user's
  shell, PATH or snapshot are read.
---

# Child processes

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: what the environment of a child holds, the options of
> `IChildEnvironmentPort`, which sites start processes, how each one gets its environment and registers its child, and
> how the registry ends them.

`packages/server/src/modules/child-processes/` owns what every child process of the server receives and what becomes of
it when the server stops. A module that starts a process imports `ChildProcessesModule`, which exports
`IChildEnvironmentPort`, `IChildProcessRegistryPort`, `IChildSpawnerPort`, `IProcessRunnerPort` and `IUserShellPort`.

## The user's shell

A child gets what a program started from the user's terminal gets, even when the server runs from the desktop app,
which a Finder, Start menu or launcher start leaves without the terminal's variables and functions. That includes the
variables the user's startup files export, tokens among them (`GITHUB_TOKEN`), as a CLI opened in a terminal
inherits them: a decision, not a leak. The server's own variables (the settings catalog) never reach a child. The
snapshot copies alias values and function bodies as written, a token in one included, into `DATA_DIR`, private to the
user, until the next read replaces them.

`IUserShellPort` (`UserShellService`):

- `refresh()` reads the user's shell; calls made while a read runs share it; `settled()` resolves once the read in
  flight ends; `refreshStale()` reads again in the background at most once a minute. `main.ts` awaits the first read
  before listening.
- The read sets `process.env.PATH`: the user's `PATH`, the process `PATH`, then `~/.local/bin` on every platform,
  Windows included (the native Claude Code installer puts `claude.exe` there, and the Cursor and Antigravity scripts
  install there; neither a login shell nor the Windows `PATH` always lists it), each folder once, the earliest
  position kept so a CLI the user put earlier wins (case-insensitive and without the trailing slash on Windows).
- `environment()`: the server's `process.env` without what started it (`withoutLauncherVariables`) over what the
  shell exports without `PATH`, `SHLVL`, `_`, `PWD` and `OLDPWD`, the base of every child's environment; a variable
  the user exports by a launcher's name (`npm_config_prefix`, `FORCE_COLOR`) reaches the children. `commandShell()`: the shell and snapshot a command line runs with.
  `problem()`: why there is none. `onRead(listener)` hears every read.
- A failed read keeps the folders, variables and command shell already there, and the problem too while an earlier
  command shell stays.

`IUserShellSourcePort` reads them. `LoginShellSourceAdapter` runs `$SHELL` with the flags of its row in `SHELLS`
(`-ilc`, which reads what a terminal does; `-c` for csh and tcsh, which accept `-l` only alone and read their rc
anyway), stdin closed, as a registered group leader without the server's own variables (`withoutServerVariables`),
ended through the registry past 10 s, past 4 MiB of output or when the server stops. It is the one child not started
through `IChildSpawnerPort`, whose command lines and environments come from this read:

- For zsh and bash, with `umask 077`, it writes the snapshot to `DATA_DIR/shell/snapshot.<shell>.tmp` with `>|`
  (over a file an earlier read left, whatever `noclobber` says). It holds the regular aliases (`alias -rL` in zsh:
  a global alias would rewrite words anywhere in a line; bash's start with `shopt -s expand_aliases`) and the
  functions a command calls: an autoloaded zsh function is loaded first (`autoload +X`) and left out when it does not
  load, and the ones the shell calls by itself are left out (`_*` completion, the zsh hooks `precmd`, `preexec`,
  `chpwd`, `periodic`, `zshaddhistory`, `zshexit`, the handlers of a missing command). zsh drops the `TRAP*`
  functions of the read's own shell first, since one runs while the snapshot is written.
- Node.js (`process.execPath`) prints the environment as JSON between `<token>:start` and `<token>:end`, the token
  new on each read and passed as a variable, so neither marker is in an environment a startup file could print; the
  `ARC_SHELL_*` variables the script, the file and the token travel in are left out. The read answers once the end marker arrives, without
  waiting for the output to close (a program a startup file leaves in the background holds it); what a logout file
  prints after it is ignored.
- A read that ends well makes the file `0600` and renames it into place, in `DATA_DIR/shell` (`0700`).
- `problem` is `unsupported` for a shell without a snapshot (`sh` and `dash` excepted: they have no functions to
  load), `failed` when the shell cannot start, prints no variables or the snapshot cannot be written, `timedOut` with
  its `seconds`; the web channel sends it as `shell.status`.

`WindowsRegistryShellSourceAdapter` reads the `PATH` (PowerShell printing the registry variables as UTF-8 JSON,
`%VAR%` expanded with user over machine over process variables) and has no command shell: `cmd.exe` has no functions
to load. These three files and `paths` are where the server reads `process.env` besides the settings
(`eslint.config.js`).

## The environment of a child

`IChildEnvironmentPort.build({ settings?, defaults?, variables?, cwd? })` (`ChildEnvironmentService`) returns the
environment of one child:

1. `IUserShellPort.environment()` (above): the server's `process.env` over what the user's login shell exports
   (`NVM_DIR`, `JAVA_HOME`, `ANDROID_HOME`), through `withoutCatalogVariables` (`utils/server-variables.util.ts`),
   which removes every variable of `SETTINGS_CATALOG` (the `env` of each setting, secrets and everything else the
   server reads for itself), whichever source has it. The server's own part comes without `PWD`, `OLDPWD`, `INIT_CWD`,
   `PROJECT_CWD` and the `npm_*` variables that the shell and the package manager that started the server exported,
   nor `FORCE_COLOR`, which `pnpm dev` sets for the server's own output (a child's output reaches the server through
   a pipe). A secret or a setting added to the catalog is held back with no further step.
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
`commandShellArgs` (`utils/command-shell.util.ts`) gives `-c '. "$1"; eval "shift 2; $2"' arc <snapshot> <line>`,
which loads the snapshot of their functions and aliases (version managers such as nvm are functions) and runs the
line with no positional parameters, as `sh -c` would; `eval` parses the line after the snapshot, since zsh parses a
`-c` script whole and expands an alias only while parsing. Without one (Windows, another shell, a failed read) the
platform's shell runs it.

## Running a command

`IProcessRunnerPort` (`ManagedProcessRunnerAdapter`) is the port the other modules start their CLIs and commands with:

- `spawn(command, args, options?)` hands the options to `IChildSpawnerPort.spawn` and returns the child.
- `run(command, args, { cwd?, signal?, input? })` writes `input` to the child's stdin and ends it (no stdin without one),
  pipes stdout and stderr into one `output` and resolves with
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
- `testing/stub-user-shell.ts`: `StubUserShell` counts refreshes and settles, holds `settled()` on `pending`, answers
  the environment, command shell and problem it was given and plays a read with `read(problem)`;
  `StubUserShellSource` answers reads in order; `shellRead(path, read?)` builds a read.
- `adapters/login-shell-source.adapter.shells.spec.ts` runs the real bash and zsh (skipped where missing) against
  startup files that define what plugin frameworks do, and runs a line with `commandShellArgs`.
- `testing/stub-process-runner.port.ts`: `StubProcessRunner` records `runs` and `spawns`, answers `run` with
  `runResult`, fails `spawn` with `spawnError`, and hands back a `FakeRunnerProcess` (`processes`,
  `testing/fake-runner-process.ts`) the spec drives with `print` and `exit` and whose stdin it reads in `written`.

## Checklist

- [ ] A new process is started through `IProcessRunnerPort` or `IChildSpawnerPort`. Only `execFile` of a short command
  builds its `env` with `IChildEnvironmentPort` and registers the child itself. No `process.platform` check for groups.
- [ ] A variable a child reads from a setting is listed in `settings`, never copied from `process.env`.
