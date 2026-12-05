---
name: child-processes
description: >
  Every child process the server starts: the child-processes module, the environment each child gets
  (IChildEnvironmentPort, ChildEnvironmentService: the server's environment without the settings catalog and the
  variables of the shell that launched it, plus what the child asks for), and ManagedProcessRunnerAdapter, the
  IProcessRunnerPort that applies it. Use when starting a process (spawn, execFile, a shell command), when a child needs
  a variable or a setting, or when a new secret or setting is added to the catalog.
---

# Child processes

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: what the environment of a child holds, the options of
> `IChildEnvironmentPort`, which sites start processes and how each one gets its environment.

`packages/server/src/modules/child-processes/` owns what every child process of the server receives. A module that
starts a process imports `ChildProcessesModule`, which exports `IChildEnvironmentPort`.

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

## Testing

- `testing/stub-child-environment.ts`: `StubChildEnvironment` returns a fixed base, `defaults`, `PWD` and `variables`,
  and records the `requests`, so a spec never depends on the machine's environment.

## Checklist

- [ ] A new process is started through `IProcessRunnerPort`, or with an `env` built by `IChildEnvironmentPort`.
- [ ] A variable a child reads from a setting is listed in `settings`, never copied from `process.env`.
