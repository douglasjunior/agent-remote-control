# AGENTS — Agent Remote Control

## Overview

**Agent Remote Control** is a NestJS application for remote control and orchestration of AI software development agents, running over the **Agent Client Protocol (ACP)** and controlled through pluggable channel interfaces (a web interface and a **Discord Bot**). The work of each conversation is a board of features and tasks that the agents read and write themselves, routed by the CEO through their statuses.

The project follows **Clean Architecture with Ports & Adapters**, decoupling the business core from external technologies (Discord, the ACP SDK, the file system and processes). Behavior and business rules are orchestrated directly by independent, cohesive **Use Cases**.

Everything in the repository is written in **English**: source code, identifiers, tests, comments, documentation (`AGENTS.md`, README, skills) and commit messages. The interface the person reads is translated into English (the default), Brazilian Portuguese and Spanish: every user-visible text of `packages/web-app` and of the desktop main process comes from the locale files, never from a literal (see the `i18n` skill).

## Repository Structure

```text
agent-remote-control/
├── .agents/                        # AI agent governance
│   └── skills/                     # Catalog of on-demand skills (SKILL.md)
├── data/                           # Runtime data persisted in DATA_DIR (outside Git), readable by its owner alone on POSIX systems (the folder 0700, the database files 0600): the SQLite database (arc.sqlite: web conversations, prompt history, global preferences such as the user language, per-conversation agent settings, agent sessions, open work and board, and the settings saved from the web), the user's own agent skills (skills/) and the JSON files the database imported (legacy-json-backup/)
├── packages/
│   ├── protocol/                   # @agent-remote-control/protocol: message contract (zod schemas) shared by server and web
│   ├── web-app/                    # @agent-remote-control/web-app: the React interface both entries render (the host capabilities each entry provides, connection, conversations, components, pages, router, theme and its startup script, push, i18n and locale files, styles), exported by file subpath
│   ├── web/                        # @agent-remote-control/web: the browser entry of the web app (main.tsx, index.html, public/, Rsbuild config) served to browsers and phones; its `p2p` build is the hosted web app of remote access
│   ├── desktop/                    # @agent-remote-control/desktop: Electron shell that runs the server as a child process and shows the web app in a renderer window built from `web-app` (supervisor, the port kept between starts, projects folder, preload bridge, windows, tray, preferences, updates), and its packaging: the Node.js download and staging scripts and `electron-builder.yml`
│   ├── p2p-server/                 # @agent-remote-control/p2p-server: NestJS signaling server of remote access; serves the `p2p` build of the web app
│   └── server/                     # @agent-remote-control/server: the NestJS application
│       ├── src/                    # NestJS application source code
│       │   ├── modules/                    # Vertical modules segregated by domain
│       │   │   ├── access-token/           # The access token of the web channel, local and remote alike
│       │   │   ├── agent/                  # ACP integration: IAgentPort port, factory, adapters, demux, the CLI login (IAgentAuthPort) and the resolution of the agent CLIs on the machine (IAgentCliResolverPort) and their availability list
│       │   │   ├── agent-definitions/      # Agent catalog (CEO, GIT_OPS, PRODUCT_OWNER, UX_DESIGNER, TECH_LEAD, DEVELOPER, CODE_REVIEWER, QA, IT_SUPPORT), their access to the board, prompts, skills and registry
│       │   │   ├── artifacts/              # Board of each conversation: features and tasks, statuses, dependencies, holders and history (IArtifactsPort)
│       │   │   ├── child-processes/        # Every child process of the server: the user's shell (IUserShellPort: its PATH merged into the process PATH, the variables it exports and the snapshot of its functions and aliases that command lines run with), its environment (IChildEnvironmentPort, the server's environment over the user's shell, without the settings catalog, plus what the child asks for), the one way to start a child with its platform policy (IChildSpawnerPort), the runner the other modules start their commands with (IProcessRunnerPort) and the registry that ends them with their process trees on shutdown (IChildProcessRegistryPort)
│       │   │   ├── database/               # SQLite database in DATA_DIR (TypeORM, better-sqlite3): connection, migrations and the contract of the legacy JSON importers
│       │   │   ├── discord/                # Discord Bot: handlers, formatters and progress utils
│       │   │   ├── host-supervisor/        # The IPC channel to the app that forked the server (ISupervisorPort): ready, restart, notify, activity (the running turns), shutdown
│       │   │   ├── legacy-import/          # The one-time import of the legacy JSON files of DATA_DIR, composed from the importers each owner module binds, finished before any module starts
│       │   │   ├── logging/                # Application logger bound to Nest's LoggerService; conversation-tagged log files
│       │   │   ├── mcp/                    # MCP endpoint (/mcp) that serves the agent tools (board, skill, project and preview requests) to agent CLIs
│       │   │   ├── orchestrator/           # Turns, per-conversation queue, delegation, cancellation and the agent tools behind the MCP endpoint
│       │   │   ├── paths/                  # DATA_DIR and WORKSPACE_DIR resolution, the boot-only PORT, HOST and WEB_STATIC_DIR (ServerEnvironmentService)
│       │   │   ├── push/                   # Web Push sent by the host: VAPID keys, device subscriptions, the sender and the notifier called when a question opens, a turn ends or an agent stops
│       │   │   ├── preview/                # Live preview: the dev server of a folder on a loopback port, its state, idle and shutdown stops
│       │   │   ├── projects/               # Projects created from the templates in packages/server/templates: git init, the preview of each project: its setup steps and services (IProjectPreviewPort) and the environment variables of each service (IProjectVariablesPort and the use cases that read, save, list and add them)
│       │   │   ├── remote/                 # Remote access: the host's identity, its signaling socket and the WebRTC transport of the web channel
│       │   │   ├── requirements/           # The tools of the machine that the projects use (Git, Node.js, pnpm): whether they run (IGitAvailabilityPort), the requirements check and the installs this system offers
│       │   │   ├── settings/               # Settings changed from the web while the server runs: catalog, saved values over environment variables over defaults, change notifications
│       │   │   ├── speech-to-text/         # Voice message transcription (ISpeechToTextPort, whisper.cpp adapter) and its setup: ISpeechSetupPort, the downloads and their checksums, binary resolution, install-speech.ts
│       │   │   ├── storage/                # File locks (IFileLockPort) and locked JSON/text files (ILockedFilesPort) through which every file store in DATA_DIR reads and changes its files, and the file system (IFileSystemPort) for the files that are only read, written once or deleted and for PATH lookups
│       │   │   ├── way-in/                 # How to reach the web app (local, LAN and remote links with the access token), announced to the terminal banner (ITerminalPort, never the logs), and the LAN links a page on the server's machine asks for (GetLanAccessUseCase)
│       │   │   └── workspace/              # Workspace directory and the news of its project folders (IProjectFoldersChangeNotifierPort), file search and uploads, and the task folders: one git worktree per task under .worktrees/ (ITaskFoldersPort)
│       │   │
│       │   │   Internal folders of a module (each module uses only the ones it needs):
│       │   │       ├── adapters/           # Secondary/technology adapters (*.adapter.ts)
│       │   │       ├── constants/          # Domain constants
│       │   │       ├── demux/              # Decomposition of streams into typed events
│       │   │       ├── entities/           # TypeORM entities of the data the module owns (*.entity.ts)
│       │   │       ├── formatters/         # Output formatting for the channel
│       │   │       ├── handlers/           # Primary/driving adapters (Discord events/commands)
│       │   │       ├── migrations/         # Versioned schema migrations (*.migration.ts), in the database module only
│       │   │       ├── models/             # Domain types and models (*.model.ts, *.type.ts)
│       │   │       ├── ports/              # Interfaces and injection Symbols (*.port.ts)
│       │   │       ├── prompts/            # Agent system prompts (*.prompt.ts)
│       │   │       ├── services/           # Concrete supporting services (*.service.ts)
│       │   │       ├── testing/            # Stubs, fakes and fixtures shared by tests
│       │   │       ├── use-cases/          # Business rules and orchestration (*.use-case.ts)
│       │   │       ├── utils/              # Pure functions shared by two or more classes (*.util.ts)
│       │   │       └── <name>.module.ts    # Module configuration and NestJS DI wiring
│       │   ├── app.controller.ts           # Root diagnostics/healthcheck controller
│       │   ├── app.module.ts               # Application root module
│       │   ├── app.service.ts              # Application root service
│       │   ├── main.ts                     # NestJS application bootstrap
│       │   └── migrate-legacy.ts           # Imports the legacy JSON files of DATA_DIR without starting the server
│       ├── test/                   # e2e tests and global test utilities
│       ├── nest-cli.json           # NestJS CLI configuration
│       ├── tsconfig.json           # Server TypeScript configuration (extends tsconfig.base.json)
│       ├── tsconfig.build.json     # Build TypeScript configuration
│       ├── rstest.config.ts        # Rstest project "server" (unit tests)
│       ├── rstest.config.e2e.ts    # Rstest configuration for e2e tests
│       ├── templates/              # Project templates that users start new projects from (web-app); outside the lint, type check and tests of the repository
│       └── package.json            # Server dependencies and scripts
├── .github/workflows/              # CI (type check, lint and tests) on pull requests; commit author check, shared from douglasjunior/workflows (no AI agent as author, committer or co-author; the owner's own pull requests have only the owner's identities as author and committer); publishes the multi-platform Docker image to Docker Hub and deploys the p2p-server and coturn on CapRover on every GitHub release; `desktop.yml` builds the desktop installers on every release and from `workflow_dispatch`
├── captain-definition-*            # CapRover definitions of the p2p-server and of the coturn TURN relay
├── deploy/coturn/                  # Image and configuration of the coturn TURN relay
├── docs/                           # Guides for the people who run and change the app (configuration, Docker, Discord, the web interface, remote access, architecture, development, build and release) and the roadmap
├── CONTRIBUTING.md                 # Checks a pull request must pass to be accepted (CI and commit authors)
├── Dockerfile                      # Production image (Debian-based) with the app and Codex
├── Dockerfile.p2p                  # Image of the p2p-server with the hosted web app
├── docker-entrypoint.sh            # Provides the CLIs listed in ARC_AGENTS at container startup
├── .dockerignore                   # Files excluded from the Docker build context
├── rstest.config.ts                # Rstest root configuration: test projects and coverage
├── tsconfig.base.json              # Compiler options shared by every package
├── eslint.config.js                # ESLint flat configuration for the whole repository
└── package.json                    # pnpm workspaces root: shared devDependencies and scripts
```

## `.agents/` Structure

- `.agents/skills/`: Skills loaded on demand by the agent. Each folder contains a prescriptive `SKILL.md`.

Before creating or changing any code, consult the catalog in `.agents/skills/`, inspecting the `description` in each frontmatter to load the mandatory rules for the topic.

## Cross-Cutting Conventions

- **Commit messages**: Conventional Commits (Angular) in **English**, imperative mood in the present tense (e.g. "add", "fix"), subject line of up to 50 characters with no trailing period. When there is detailed context, separate the body with a blank line.
- **No agent attribution**: Nothing written for the repository says that an AI agent produced or helped with it. Commits carry no `Co-Authored-By` trailer naming an agent and no session link, and pull request descriptions, issue and review comments, code comments and documentation carry no "Generated with" line or similar signature.
- **Language**: Everything in **English** — identifiers, file names, classes, interfaces, methods, variables, test descriptions (`describe`, `it`), comments, documentation, skills and commit messages.
- **Testing with Rstest**:
  - Unit tests live side by side with the files under test, following the `*.spec.ts` pattern.
  - Target of **100% coverage** of executable production code lines.
  - `rs.mock` is restricted **exclusively to external I/O boundaries** (third-party SDKs such as Discord.js and the ACP SDK, and native Node modules such as `node:fs` and `node:child_process`). Internal code in `packages/server/src/` is **never** mocked with `rs.mock`; use stubs/fakes that implement the ports (`implements IMyPort`).
- **Ban on barrel exports (`index.ts`)**:
  - Do not use `index.ts` files that re-export symbols from folders or modules. Always import directly from the symbol's source file to avoid unnecessary coupling and circular dependencies.

## Writing Comments and Documentation

All text kept in the repository describes the **current state**, written for whoever reads the file today without consulting the repository history or earlier conversations:

- **Describe what is, never the transition**: Write from the consolidated result. Phrases such as "no longer", "became", "now is", "used to be", "instead of" and "without needing to" are forbidden, except when recording business decisions in commit messages or migration specs.
- **Negate only to prevent a plausible mistake**: A negative constraint ("do not use X") is only justified when a competent reader would try X and the sentence explains why it would fail.
- **Three-question test before commenting**:
  1. Does it say something the code does not express?
  2. Would a competent reader try the alternative it rules out?
  3. Will it still be true after the next refactor?
- **Mandatory pruning pass**: Before finishing any task, inspect the documentation and comment additions in the diff (`git diff`) and cut whatever is redundant or obvious.

## Essential Commands

All commands run from the repository root and apply to every package in `packages/`.

- Install dependencies: `pnpm install`
- Development mode with watch, server and web together: `pnpm dev` (`pnpm dev:server` or `pnpm dev:web` for one of them)
- Desktop app in development (builds protocol, server, web and the main process, starts the renderer's Rsbuild dev server, then starts Electron): `pnpm dev:desktop`
- Desktop installer for this machine (downloads the pinned Node.js, stages the server and the web app, runs electron-builder): `pnpm package:desktop`
- Remote access locally: `pnpm dev:p2p-server` and `pnpm dev:web:p2p` (the web app in `p2p` mode)
- Preview the built web app: `pnpm preview:web`
- Import the legacy JSON files of `DATA_DIR` into the database without starting the server (the server also does it on boot): `pnpm migrate:legacy`
- Every package script runs from its own folder (`packages/server`, `packages/web`, `packages/web-app`, `packages/desktop`); the root scripts delegate to them. The server resolves `.env`, `data/` and `workspaces/` from the repository root through `repository-root.util.ts`, whatever the working directory.
- Build: `pnpm build`
- TypeScript static type checking: `pnpm ts`
- Two TypeScript compilers are installed: `typescript-native` (TypeScript 7) type checks (`ts` and the check in the web `build`), and `typescript` (TypeScript 6) serves the tools that use the compiler API (typescript-eslint, the Nest CLI) and emits `protocol`. Both ship a `tsc` binary, so package scripts call each one by its path in `node_modules`.
- Linter: `pnpm lint`
- Code formatting via ESLint: `pnpm format` (or `pnpm lint:fix`)
- Run unit tests: `pnpm test` (`TEST_LOGS=true pnpm test` also prints the server's Nest logs)
- Test coverage: `pnpm test:cov`, which fails below 100% of the lines, statements and functions of production code (the thresholds and exclusions of the root `rstest.config.ts`)
- End-to-end (e2e) tests: `pnpm test:e2e`

## Mandatory Rules for AI Agents

1. **Consult skills before acting**: Before creating or changing code, check the catalog in `.agents/skills/` and follow the governing skill.
2. **Follow the NestJS Clean Architecture pattern**:
   - Use cases orchestrate business rules (`*.use-case.ts`).
   - Ports define interfaces and injection Symbols (`*.port.ts`).
   - Adapters implement technical ports (`*.adapter.ts`).
   - Dependency injection via `@Inject(IMyPort)`.
   - NestJS modules configure providers by binding the Symbol to the concrete class (`{ provide: IMyPort, useClass: MyAdapter }`).
3. **Orchestration via Use Cases**: All business logic and flow coordination is done exclusively by Use Case classes (`*.use-case.ts`). Do not use workflow classes.
4. **No barrel exports**: Import classes, ports and types directly from their definition file, without `index.ts`.
5. **No obvious comments**: Do not repeat what the code, typing or signature already says.
6. **Stubs and fakes for internal dependencies**: Isolate internal `packages/server/src/` dependencies by injecting stubs in the constructor or overriding providers in the testing module (`createTestingModule` from `test/testing-module.ts`); `rs.mock` is reserved for external I/O boundaries.
7. **Pruning pass before finishing**: Check comments and text introduced in the diff and remove any noise before submitting.
8. **Mandatory type checking, lint and tests on every change**: Any code change in the project requires running `pnpm ts`, `pnpm lint` and `pnpm test:cov`, which fails below 100% of the lines, statements and functions of production code (plus `pnpm test:e2e` when touching entry points). `CONTRIBUTING.md` lists every check a pull request must pass. Code formatting is the sole responsibility of ESLint (`pnpm format`). No delivery can be completed with TypeScript errors, lint errors or test failures.
9. **Skills in sync with the code**: Every change to a port contract, public signature, lifecycle or rule described in a skill updates the skill in the same commit. Before finishing, compare the skills of the touched module against the `git diff`.
10. **Delivery review before committing**: After every fix, feature or change made from a code review, apply the `delivery-review` skill to the `git diff` before committing, through a separate reviewer agent with fresh context when the tool allows. Confirmed findings are fixed in the same delivery.
