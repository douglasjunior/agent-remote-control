# Preview service variables Implementation Plan

> **For implementers:** implement only the tasks you are asked for, one at a time, without committing; decisions that belong to the person become gaps. Steps use checkboxes (- [ ]) for tracking.

Spec: `docs/superpowers/specs/2026-12-19-preview-service-variables-design.md` (pull request #73).

**Goal:** A person enters per-service environment variables (credentials such as reCAPTCHA, Firebase or Stripe keys) in a "Variables" form of the preview panel; ARC stores them in `arc.sqlite`, passes them to every process a service runs, restarts only the services whose passed environment changed, masks them in every preview output, and lets the Tech Lead add keys (never values) through two new agent tools. Values never travel through the conversation, the agents' context or tools, the logs or the preview output, and the data folder and database files become readable by their owner alone on POSIX systems.

**Architecture:** The `projects` module owns the table `project_service_variable`, `IProjectVariablesPort` (`SqliteProjectVariablesAdapter`, with `onChange(listener)` that hears the project, never values) and four exported use cases (`ReadProjectVariablesUseCase`, `SaveProjectVariablesUseCase`, `ListVariableKeysUseCase`, `AddVariableKeysUseCase`). The pure rules (key pattern, reserved keys, limits, control characters, duplicates, issue codes) live in `packages/protocol/src/project-variables.ts`, because the server use cases and the web form must apply the same rules. The `preview` module follows: `PreviewRunsService` keeps a per-project in-memory snapshot of the values (loaded from the port on first use) and an `OutputMasker` per project; `PreviewVariablesChangesService` listens to `IProjectVariablesPort.onChange` and calls `PreviewRunsService.applyVariables(project)`, which refreshes the snapshot, masks again and calls `PreviewRun.applyVariables`; each `ServiceRun` records the set its current start passed and a change is detected against that record. Values enter `PreviewProcessOptions.variables` (required) and `ShellPreviewProcessAdapter` merges them under ARC's own variables. The `web` module answers the commands to the requester and broadcasts value-free changes (`missing`). The `orchestrator` module offers `project_get_variables` and `project_add_variables` (tools and tags) to the roles with `projectAccess.setPreview` (the Tech Lead). The `database` module's factory tightens `DATA_DIR`, `arc.sqlite`, `-wal` and `-shm` through a new `IFileSystemPort` method of the `storage` module before TypeORM opens the database. The web app adds the "Variables" button, dialog and attention marker beside "Preview commands".

**Tech stack:** NestJS, TypeORM with better-sqlite3 (`SqliteTransactionService` for the read-change-write), zod in `packages/protocol`, React in `packages/web-app`, Rstest (`rs.mock` only for `node:fs`-style boundaries).

Per-file test command used below (from the repository root): `pnpm exec rstest run <path-to-spec>`. Type check and lint: `pnpm ts`, `pnpm lint`.

## Questions asked and decisions made

Earlier in the conversation:
- D-a — Are variables per project or per service? → Per service; each service has its own keys and values.
- D-b — Is there a backward compatibility layer? → None. On upgrade the person asks the TL to record the preview again. The rule "agent writes credentials to the ignored `.env` / asks for them in chat" is removed, not kept beside the new path.
- D-c — What does the panel show? → A second button next to "Preview commands": "Variables". It opens a form with one block per service of the recorded preview, two columns, key on the left and value on the right. The person (a developer) sees and edits keys and values in plain text; nothing is masked for them.
- D-d — What rule does the TL follow for environment in commands? → Preview commands set no environment variable unless the app needs it and cannot get it from its own configuration or from what ARC already sets; the usual exception is a dependency's port the app reads under its own name (`DB_PORT={port:mysql}`). App defaults stay in the app's own configuration (for example a `.env` created from the example by a setup step and ignored by git). Port markers (`{port}`, `{port:<name>}`) stay in commands; form values are literal.
- D-e — What can agents do with the variables? → They never read the values. They can list which keys each service has (and whether each has a value) and add new keys. They cannot delete keys, set or change values, or read values. ARC guarantees a service never holds duplicate keys; adding a key that exists changes nothing.

Gap round:
- g1 Names — Who defines the keys of each service? → The TL adds keys (through its tool) and the person can also add and delete keys in the form.
- g2 Agent access — Can agents read the values? → Never; agents see keys and whether they have a value. Requirements: values are masked in preview output that reaches agents; the processes agents run themselves do not receive the values.
- g3 Empty key — A key with no value when a service starts? → The service starts and the key is not passed to its processes (so the app's own default applies; passing it empty would override the app's `.env` value).
- g4 Request — How does the agent ask the person to fill a key it added? → In the chat (it tells the person to fill it in Preview → Variables and ends its turn); no new question type. Additionally, while any key of the shown project's services has no value, the "Variables" button shows an attention marker; in the form, keys without value are highlighted, and the person fills or deletes them.
- g5 On save — What restarts? → Only the services whose passed environment changed restart, in every active run of the project (project folder and task folders); the others keep running. Adding a key without value changes nothing passed, so it restarts nothing.
- g6 Setup steps — Do they get variables? → Only services have variables; setup steps receive none (they already run with the user's shell environment and home config such as `~/.npmrc`). Generating a config file from variables belongs in the service's `prepareCommand`.
- g7 Storage — Where are values stored? → A table in `arc.sqlite` (project, service, key, value), and ARC keeps the data folder at mode 0700 and the database files (`arc.sqlite`, `-wal`, `-shm`) at 0600, tightening existing ones at startup on POSIX systems.
- g8 Removed service — What happens to the variables of a service the TL no longer records (removed or renamed)? → They stay stored under the service name, hidden while no service has that name, and come back if a service with that name reappears. Agents never delete variables, not even indirectly.

## Gaps

None.

## Documentation impact

The deliberate drift this delivery makes in the project's authoritative docs. All of it is Task 1, before any code. The target is the docs, never the spec. Each document keeps its structure: the right section is rewritten, no appendix is added.

| Document | What diverges after the delivery, and why (spec) |
|---|---|
| `.agents/skills/preview/SKILL.md` | "Starting" and `ShellPreviewProcessAdapter`: every process of a service (`cleanupCommand`, `prepareCommand`, `command`, bundled `buildCommand`) gets the service's variables under ARC's own, setup steps get none; a start failure carries only the error code (spec "Injection into processes"). "Runs": `PreviewRunsService` holds the per-project snapshot and `OutputMasker`, `PreviewVariablesChangesService`, `applyVariables` and the restart rules by state, `ServiceRun` records the passed set, variables are not part of the run's `definition` (spec "Ownership and flow", "Restart on save"). Output logs: the masker in `OutputLog.keep()` and the `reset` when values change (spec "Masking"). "Web app": the "Variables" button, dialog and attention marker in both panel headers. |
| `.agents/skills/projects/SKILL.md` | New rules under the module: table `project_service_variable`, `IProjectVariablesPort`, the four use cases, hidden services, revision and scope of a save, keys and values rules, reserved keys; the module exports the new port and use cases; frontmatter `description` names variables (spec "Ownership and flow", "Data and storage", "Keys and values", "Revision and scope of a save"). |
| `.agents/skills/web-channel/SKILL.md` | The new `project.variables.*` commands and events, the `project.variables.changed` broadcast with `missing`, `project.variables.save` logged by type, the `PROTOCOL_VERSION` rule applied (spec "Web channel and form"). |
| `.agents/skills/database/SKILL.md` | The adapter table row for `SqliteProjectVariablesAdapter`; the `DatabaseModule` factory tightens `DATA_DIR` (0700), `arc.sqlite`, `-wal` and `-shm` (0600) on POSIX before TypeORM opens the database, with the `EPERM`/`EROFS` warning (spec "Data and storage"). |
| `.agents/skills/storage/SKILL.md` | `IFileSystemPort` gains `restrictToOwner`; the frontmatter and the module paragraph mention it (spec "Data and storage"). |
| `.agents/skills/orchestrator/SKILL.md` and `references/agent-tools.md` | Two tools, `project_get_variables` and `project_add_variables`, offered with `projects.setPreview`; both interfaces; the list of tools of the Tech Lead; results with a reason and a `code` (spec "Agent tools and capabilities"). |
| `.agents/skills/agent-definitions/SKILL.md`, `references/agent-skills.md`, `references/tech-lead-prompt.md`, `references/ceo-prompt.md` | `ProjectAccess.setPreview` also grants the two variable tools; the `project-preview` skill drops the credentials-in-`.env` rule and adds the variables flow, the environment-in-commands rule, the `{port}` and `git check-ignore` rules; the CEO prompt gains the rule for keys waiting for values (spec "Agent guidance"). |
| `.agents/skills/i18n/SKILL.md` | The `projectVariables.*` codes and the issue and refusal texts of the form in the `messages` and `preview` namespaces; the list of server prose that carries a `code` includes `project.variables.result` (spec "Documentation and skills to update"). |
| `.agents/skills/web-app/SKILL.md` | The preview folder lists the variables dialog, editor and hooks (spec "Web channel and form"). |
| `.agents/skills/logging/SKILL.md` | Variable values are one more thing that never goes through the logger; the variables commands are logged by type only (spec "Masking"). |
| `docs/WEB.md` | The "Projects and preview" paragraph describes the "Variables" button, that credentials go there and not in chat or commands, the attention marker and the restart on save (spec "Web channel and form", "Restart on save"). |
| `AGENTS.md` | The `projects` module line names the variables port and use cases; the `data/` line says the folder and database files are readable by their owner alone on POSIX (spec "Data and storage"). |
| Release notes "Upgrading" | Text of the next GitHub release (not a repository file, see `docs/build-and-release.md`): the protocol version; previews that hold credentials in commands or `.env` need the Tech Lead to record the preview again with the credentials moved to Variables (spec "Documentation and skills to update"). Nothing to write in the repository. |

## TC → Task

(required) unless marked (recommended).

| TC | Tasks | TC | Tasks |
|---|---|---|---|
| TC-1 | 5, 10, 13 | TC-34 | 9 |
| TC-2 | 4, 5, 13 | TC-35 | 9 |
| TC-3 | 5, 13 | TC-36 | 9 |
| TC-4 | 5, 10, 13 | TC-37 | 9 |
| TC-5 | 2, 5, 13 | TC-38 | 7, 10, 11 (log search: manual) |
| TC-6 | 2, 5, 13 | TC-39 | 4 |
| TC-7 | 2, 5, 13 | TC-40 | 3 |
| TC-8 (rec) | 2, 13 (Windows start: manual) | TC-41 | 3 |
| TC-9 | 5, 13 | TC-42 (rec) | 3 (real Windows: manual) |
| TC-10 | 4 | TC-43 | 4, 5 |
| TC-11 | 6 | TC-44 | 5 |
| TC-12 (rec) | 10, 13 | TC-45 (rec) | 5 |
| TC-13 | 6 | TC-46 | 4, 5 |
| TC-14 | 6 | TC-47 | 12 |
| TC-15 | 6 | TC-48 | 12 |
| TC-16 | 6, 8 | TC-49 | 12 |
| TC-17 | 6 | TC-50 | 12 |
| TC-18 (rec) | manual | TC-51 (rec) | manual |
| TC-19 (rec) | 6 (end to end: manual) | TC-52 | 2, 5, 13 |
| TC-20 | 8 | TC-53 | 2, 5, 13 |
| TC-21 | 4, 5, 8 | TC-54 | 7 |
| TC-22 | 5, 8 | TC-55 | 5 |
| TC-23 (rec) | 8 | TC-56 | 9 |
| TC-24 | 8 | TC-57 | 8 |
| TC-25 | 5, 11 | TC-58 | 12 |
| TC-26 | 5, 11 | TC-59 | 5, 11 |
| TC-27 | 5, 11 | TC-60 (rec) | 3 (real bind mount: manual) |
| TC-28 | 5, 11 | TC-61 | 10, 13 |
| TC-29 | 5, 11 | TC-62 | 13 |
| TC-30 | 11 | TC-63 | 2, 5, 11, 13 |
| TC-31 | 11 | TC-64 | 5, 11 |
| TC-32 | 11 | TC-65 | 12 |
| TC-33 | 9 | TC-66 | 9 |

### Manual validation

Cases that need the real application, a real shell, a real OS or a language model; each also has the automated parts named above.

- TC-18 (recommended): the command's own `VAR=x cmd` assignment winning over the form's value is shell semantics; run it once in the real app.
- TC-19 (recommended): the form value over the user's shell export needs the real login shell read at startup; the merge itself is tested in Task 6.
- TC-38 (required, automated parts in 7, 10, 11): search `DATA_DIR/logs`, the desktop app's `server-output.log` and the `conversation_entry` rows for a stored value after the flows of the case.
- TC-34 (required, automated in 9): confirm in the real app that the conversation entry made by "Request a fix" holds `•••`.
- TC-42 (recommended): start ARC on a real Windows machine.
- TC-60 (recommended): start ARC with `DATA_DIR` on a bind mount of another uid, or read-only.
- TC-51 (recommended): the Tech Lead's end-to-end behavior is a model's; read its tool calls and messages in a real conversation.
- TC-8 (recommended): a 16 KiB value starts a service on Windows.

## Tasks

### Task 1: Documentation and skills

**Goal:** Bring the docs named in "Documentation impact" to the post-delivery state, so the later tasks are read against them.

**Files (modify):**
- `.agents/skills/preview/SKILL.md`, `.agents/skills/projects/SKILL.md`, `.agents/skills/web-channel/SKILL.md`, `.agents/skills/database/SKILL.md`, `.agents/skills/storage/SKILL.md`
- `.agents/skills/orchestrator/SKILL.md`, `.agents/skills/orchestrator/references/agent-tools.md`
- `.agents/skills/agent-definitions/SKILL.md`, `.agents/skills/agent-definitions/references/agent-skills.md`, `.agents/skills/agent-definitions/references/tech-lead-prompt.md`, `.agents/skills/agent-definitions/references/ceo-prompt.md`
- `.agents/skills/i18n/SKILL.md`, `.agents/skills/web-app/SKILL.md`, `.agents/skills/logging/SKILL.md`
- `docs/WEB.md`, `AGENTS.md`

**Interface:**
- Consumes: the spec sections named in "Documentation impact".
- Produces: skills and docs that describe the names this plan creates (`IProjectVariablesPort`, `SqliteProjectVariablesAdapter`, `ReadProjectVariablesUseCase`, `SaveProjectVariablesUseCase`, `ListVariableKeysUseCase`, `AddVariableKeysUseCase`, `PreviewVariablesChangesService`, `OutputMasker`, `IFileSystemPort.restrictToOwner`, `project.variables.get|keys|save`, `project.variables`, `project.variables.keyList`, `project.variables.result`, `project.variables.changed`, `project_get_variables`, `project_add_variables`, `projectVariables.*` codes, `PROTOCOL_VERSION` 21).

**Steps:**
- [ ] Read `.agents/skills/skill-authoring/SKILL.md` and follow it (current state only, no "became"/"no longer", frontmatter `description` kept in sync, line limits).
- [ ] `preview/SKILL.md`: rewrite the bullet of `ShellPreviewProcessAdapter` ("Stopping") and the "Starting" bullet on process environment (variables merged under ARC's own; setup steps none; start failure carries only the error code); add the snapshot, `applyVariables`, the restart rules by state and the record of `ServiceRun` to "Runs"; add the masker and the `reset` on change to the `OutputLog` bullet; extend "Web app" with the "Variables" button next to "Preview commands" and its marker.
- [ ] `projects/SKILL.md`: add a "Project variables" section after "Project preview" (table, port and its `update(project, decide)` over `project_preview`, the use cases and their outcomes, hidden services, revision, keys and values rules), update the frontmatter `description` and the export sentence.
- [ ] `web-channel/SKILL.md` (the "Projects and previews" bullet at line ~155), `database/SKILL.md` (adapter table, permissions paragraph), `storage/SKILL.md` (`IFileSystemPort` line and frontmatter), `orchestrator/SKILL.md` (line ~148) and `references/agent-tools.md` (table rows, the Tech Lead sentence), `agent-definitions` files, `i18n/SKILL.md`, `web-app/SKILL.md` (preview folder), `logging/SKILL.md` (never-through-the-logger bullet).
- [ ] `docs/WEB.md` "Projects and preview" paragraph and `AGENTS.md` (`projects/` and `data/` lines).
- [ ] Compare each edited section against the plan's names; run `pnpm lint` (markdown is not linted, so only check nothing else changed).

### Task 2: Protocol — rules, schemas, messages, version

**Goal:** One shared contract: the rules a variable obeys, the commands, events and message codes, and the bumped protocol version.

**Files:**
- Create: `packages/protocol/src/project-variables.ts`, `packages/protocol/src/project-variables.spec.ts`
- Modify: `packages/protocol/src/messages/project-messages.ts`, `packages/protocol/src/client-command.ts` (+ `client-command.spec.ts`), `packages/protocol/src/server-event.ts` (+ `server-event.spec.ts`), `packages/protocol/src/protocol-version.ts`, `packages/protocol/src/server-message.spec.ts` (if it enumerates codes)

**Interface:**
- Consumes: `previewNameSchema` (`preview.ts`), `codedFieldsShape` (`message-text.ts`), `reasonOf`/`failureOf` (`server-message.ts`).
- Produces (exact names used by every later task):
  - constants `MAX_VARIABLE_KEY_LENGTH = 128`, `MAX_VARIABLE_VALUE_BYTES = 16 * 1024`, `MAX_VARIABLES_PER_SERVICE = 64`, `MAX_VARIABLES_SAVE_BYTES = 192 * 1024`, `RESERVED_VARIABLE_KEYS = ['PORT', 'HOST', 'BROWSER', 'FORCE_COLOR', 'NO_COLOR', 'PWD']`, `RESERVED_VARIABLE_PREFIX = 'ARC_'`
  - schemas and types: `projectVariableSchema` (`{ key, value }`), `serviceVariablesSchema` (`{ service: previewNameSchema, variables: ProjectVariable[] }`), `ServiceVariables`, `serviceVariableKeysSchema` (`{ service, keys: { key, hasValue }[] }`), `ServiceVariableKeys`, `projectVariableIssueSchema` (`{ path, reason, ...codedFieldsShape }`), `ProjectVariableIssue`
  - functions `variableKeyProblem(key: string): 'projectVariables.invalidKey' | 'projectVariables.reservedKey' | null`, `variableValueProblem(value: string): 'projectVariables.controlCharacter' | 'projectVariables.valueTooLong' | null`, `variableIssues(services: readonly ServiceVariables[]): ProjectVariableIssue[]` (paths `['services', i, 'variables', j, 'key' | 'value']`, `['services', i]` for too many keys), `saveCommandBytes(command: object): number` (UTF-8 bytes of `JSON.stringify` of the whole command as sent) and `saveTooLargeIssue(bytes: number): ProjectVariableIssue | null` (path `[]`, code `projectVariables.saveTooLarge`, when `bytes` exceeds `MAX_VARIABLES_SAVE_BYTES`), `compareVariableKeys(a: string, b: string): number` (ASCII-folded order, equal to SQLite `NOCASE`)
  - message codes `projectVariables.invalidKey`, `.reservedKey`, `.duplicateKey`, `.valueTooLong`, `.controlCharacter`, `.tooManyKeys`, `.saveTooLarge`, `.unknownService`, `.noRecordedPreview` (unknown project reuses `preview.unknownProject`)
  - client commands `project.variables.get { requestId, project }`, `project.variables.keys { requestId, project }`, `project.variables.save { requestId, project, revision, services: ServiceVariables[] }` (services array `.max(16)`, key and value strings unbounded in the schema so the server answers `invalid` instead of dropping the command)
  - server events `project.variables { requestId, project, services: ServiceVariables[], revision }`, `project.variables.keyList { requestId, project, services: ServiceVariableKeys[], missing }`, `project.variables.result { requestId, project, result: saved { revision } | invalid { issues } | conflict { services, revision } (both nullable) | refused { reason, ...codedFieldsShape } }`, `project.variables.changed { project, missing }`
  - `PROTOCOL_VERSION = 21`
- Test cases: TC-5, TC-6, TC-7, TC-8, TC-52, TC-53, TC-63

**Steps:**
- [ ] Write `project-variables.spec.ts` (failing): key `API_KEY` and `_x1` are valid; `1BAD-KEY`, an empty key and a 129-character key give `projectVariables.invalidKey`; a 128-character key is valid; `PORT`, `host`, `Pwd`, `ARC_X`, `arc_x`, `FORCE_COLOR`, `no_color`, `Browser` give `projectVariables.reservedKey`; a value of exactly 16,384 UTF-8 bytes (ASCII, and multi-byte characters filling the same byte count) is valid and one byte more gives `valueTooLong`; a value with NUL or `\u0007` gives `controlCharacter` while tab, LF and CR are valid; `variableIssues` on a service holding `Token` and `TOKEN` flags the second with `duplicateKey` at its `key` path, on 65 variables flags the service with `tooManyKeys`, and on two services each holding `TOKEN` returns no issue; every issue carries `code`, `params` and the English `reason`; `compareVariableKeys('b', 'A')` is positive; `saveCommandBytes` of a command holding a multi-byte value counts the UTF-8 bytes of its whole `JSON.stringify` (type, request id and envelope included); `saveTooLargeIssue` is `null` at exactly 196,608 bytes and an issue with the code one byte over.
- [ ] Add to `client-command.spec.ts` and `server-event.spec.ts`: each new command and event parses its example and rejects a missing `requestId` or a service name that is not a preview name; `project.variables.save` accepts 65 variables in one service. Add a spec line asserting each new code has an English text with its placeholders.
- [ ] Run: `pnpm exec rstest run packages/protocol/src/project-variables.spec.ts packages/protocol/src/client-command.spec.ts packages/protocol/src/server-event.spec.ts` and see them fail.
- [ ] Implement `project-variables.ts`, add the codes to `PROJECT_MESSAGES` (English texts with `{{max}}`/`{{key}}`/`{{service}}`/`{{project}}` parameters), add the commands to the `clientCommandSchema` union and the events to the `serverEventSchema` union next to the `project.preview*` ones, set `PROTOCOL_VERSION = 21`.
- [ ] Run the same command and see it pass; run `pnpm ts` and `pnpm lint`. `pnpm ts` fails in `packages/web-app` until Task 13 adds `PROJECT_TEXTS` entries; add the nine `PROJECT_TEXTS` entries in `packages/web-app/src/i18n/server-messages/project.ts` and the three locale texts in `messages.json` in this task so the type check stays green (the texts are English, Brazilian Portuguese and Spanish; `locales.spec.ts` checks the parity).

### Task 3: Storage — owner-only data folder and database files

**Goal:** `DATA_DIR` is 0700 and `arc.sqlite`, `arc.sqlite-wal` and `arc.sqlite-shm` are 0600 on POSIX before TypeORM opens the database; a refusal by the mount warns and goes on; nothing is attempted on Windows.

**Files:**
- Modify: `packages/server/src/modules/storage/ports/file-system.port.ts`, `.../adapters/node-file-system.adapter.ts` (+ `node-file-system.adapter.spec.ts`), `.../testing/stub-file-system.port.ts` (+ `stub-file-system.port.spec.ts`), `packages/server/src/modules/database/database.module.ts` (+ `database.module.spec.ts`)

**Interface:**
- Consumes: `IFileSystemPort` and `StorageModule` (already exports it), `DataDirectoryService`.
- Produces:
  ```ts
  export type OwnerOnlyEntry = {
    readonly path: string;
    readonly kind: 'directory' | 'file';
    /** Created (a directory with its parents, a file empty) when missing; otherwise only an existing one is tightened. */
    readonly create: boolean;
  };
  // IFileSystemPort
  /** Directories to 0700, files to 0600, in order; on Windows nothing. `EPERM` and `EROFS` log a warning and go on. */
  restrictToOwner(entries: readonly OwnerOnlyEntry[]): Promise<void>;
  ```
  `StubFileSystem.restricted: OwnerOnlyEntry[][]` records each call. `DatabaseModule`'s `useFactory` becomes `async`, injects `DataDirectoryService` and `IFileSystemPort` (imports `StorageModule`), calls `restrictToOwner([{ path: directory, kind: 'directory', create: true }, { path: arcSqlite, kind: 'file', create: true }, { path: `${arcSqlite}-wal`, kind: 'file', create: false }, { path: `${arcSqlite}-shm`, kind: 'file', create: false }])` before returning the TypeORM options.
- Test cases: TC-40, TC-41, TC-42, TC-60

**Steps:**
- [ ] Extend the `node:fs/promises` mock of `node-file-system.adapter.spec.ts` with what the adapter uses (`chmod`, `mkdir`, `writeFile` are already mocked; add `stat` only if used). Write failing tests: a directory entry is created with `mkdir(path, { recursive: true, mode: 0o700 })` and `chmod(path, 0o700)`; a file entry with `create: true` is created empty without truncating an existing one (`writeFile(path, '', { flag: 'a', mode: 0o600 })`) and `chmod(path, 0o600)`; a file entry with `create: false` whose `chmod` fails with `ENOENT` is skipped silently; `EPERM` and `EROFS` from `chmod` log one warning naming the path (spy on `Logger.prototype.warn`) and the next entries still run; another error code rejects; with `process.platform` set to `win32` (the existing `Object.defineProperty(process, 'platform', ...)` pattern of this spec) no function of `fs` is called.
- [ ] `database.module.spec.ts`: with a real temp `DATA_DIR` set to mode 0755 holding an `arc.sqlite` 0644 and a `-wal` file 0644, compiling `createTestingModule({ imports: [DatabaseModule] })` leaves the folder 0700 and the three files 0600 (assert with `statSync(...).mode & 0o777`, skipped when `process.platform === 'win32'`); with an empty `DATA_DIR` the folder is 0700 and `arc.sqlite` is 0600 after a saved row; a provider override of `IFileSystemPort` by `StubFileSystem` receives the four entries in the order above.
- [ ] Run: `pnpm exec rstest run packages/server/src/modules/storage packages/server/src/modules/database/database.module.spec.ts` and see them fail.
- [ ] Implement the port method, the adapter, the stub and the factory.
- [ ] Run the same command and see it pass; run `pnpm ts` and `pnpm lint`.

### Task 4: Projects data — table, migration, port, adapter

**Goal:** Variables are stored per (project, service, key) in `arc.sqlite` through `IProjectVariablesPort`, read and replaced in a transaction that also reads `project_preview`, and survive a restart.

**Files:**
- Create: `packages/server/src/modules/projects/entities/project-service-variable.entity.ts`, `.../ports/project-variables.port.ts`, `.../adapters/sqlite-project-variables.adapter.ts` (+ `.spec.ts`), `.../utils/stored-preview.util.ts` (+ `.spec.ts`), `.../utils/project-variables.util.ts` (+ `.spec.ts`), `packages/server/src/modules/database/migrations/1795400000000-create-project-service-variable.migration.ts` (+ `.spec.ts`)
- Modify: `packages/server/src/modules/database/constants/database-schema.constant.ts` (entity and `CreateProjectServiceVariable1795400000000` registered), `.../adapters/sqlite-project-preview.adapter.ts` (uses `parseStoredPreview`), `.../testing/stub-project-ports.ts` (+ `StubProjectVariablesPort`), `.../projects.module.ts` (provider and export)

**Interface:**
- Consumes: `SqliteTransactionService.run`, `projectPreviewSchema`, protocol `ServiceVariables`, `compareVariableKeys`.
- Produces:
  ```ts
  export type StoredVariable = { readonly service: string; readonly key: string; readonly value: string };
  export type VariablesContext = { readonly preview: ProjectPreview | null; readonly stored: readonly StoredVariable[] };
  /** Replaces every row of `services` with `rows`. */
  export type VariablesChange = { readonly services: readonly string[]; readonly rows: readonly StoredVariable[] };
  export type VariablesDecision<Result> = { readonly change?: VariablesChange; readonly result: Result };
  export interface IProjectVariablesPort {
    /** Every stored variable of the project, hidden services included, by service then key ignoring case. */
    all(project: string): Promise<readonly StoredVariable[]>;
    /** Reads the recorded preview and the stored rows in one transaction, applies the decision's `change`, then tells the listeners (only when there is a `change`). */
    update<Result>(project: string, decide: (context: VariablesContext) => VariablesDecision<Result>): Promise<Result>;
    /** `listener` hears the project name, never values. */
    onChange(listener: (project: string) => void): () => void;
  }
  export const IProjectVariablesPort = Symbol('IProjectVariablesPort');
  ```
  Entity `ProjectServiceVariableEntity` (`@Entity('project_service_variable')`, `@PrimaryColumn({ type: 'text' }) project`, `service`, `@PrimaryColumn({ type: 'text', collation: 'NOCASE' }) key`, `@Column({ type: 'text' }) value`). `parseStoredPreview(text: string): ProjectPreview | null`. Util `project-variables.util.ts`: `visibleServices(preview: ProjectPreview): string[]`, `visibleVariables(preview, stored): ServiceVariables[]` (recorded order, keys by `compareVariableKeys`), `variablesRevision(services: readonly ServiceVariables[]): string` (first 16 hex digits of the sha256 of the JSON of `[[service, [[key, value], ...]], ...]`), `missingValue(services): boolean`. `StubProjectVariablesPort(previews: StubProjectPreviewPort)` keeps rows in a map, reads the recorded preview from `previews.byProject`, notifies like the adapter, exposes `rows(project)`.
- Test cases: TC-2, TC-10, TC-21, TC-39, TC-43, TC-46

**Steps:**
- [ ] Write the failing specs: migration spec (pattern of `1795390000000-add-preview-cleanup-command.migration.spec.ts`: table exists after `up`, inserting `Token` then `TOKEN` for the same project and service violates the primary key while the same key for another service is accepted, `down` drops the table); `sqlite-project-variables.adapter.spec.ts` on `createInMemoryDataSource` (`database/testing/in-memory-data-source.ts`): `all` returns rows by service then key ignoring case and keeps the first spelling; `update` hands `decide` the parsed recorded preview (`null` for none or an unreadable one) and the stored rows; a `change` replaces only the named services' rows and leaves the rest (hidden services) untouched; a decision with no `change` writes nothing and does not notify; a throwing `decide` rolls everything back; listeners hear `project` only; saving a project preview through `SqliteProjectPreviewAdapter.save` with fewer services leaves every variable row (no cascade); a variable survives destroying and initializing a file-backed `DataSource` over the same temp file; the value is readable in the table with `SELECT` (the row holds project, service, key, value); `project-variables.util.spec.ts` (visible services follow the recorded order, hidden rows are left out, keys by `compareVariableKeys`, the revision changes with a key, a value or a service and not with hidden rows, `missingValue`); `stored-preview.util.spec.ts`.
- [ ] Run: `pnpm exec rstest run packages/server/src/modules/projects packages/server/src/modules/database` and see them fail.
- [ ] Implement entity, migration (`CREATE TABLE "project_service_variable" ("project" text NOT NULL, "service" text NOT NULL, "key" text NOT NULL COLLATE NOCASE, "value" text NOT NULL, PRIMARY KEY ("project", "service", "key"))`, `down` drops it), registration in `DATABASE_ENTITIES` and `DATABASE_MIGRATIONS`, port, adapter (one `SqliteTransactionService.run`: select the preview row, `all` the project's rows, call `decide`, `DELETE ... WHERE project = ? AND service IN (...)`, `INSERT` the rows), util, stub, module wiring; point `SqliteProjectPreviewAdapter.parse` at `parseStoredPreview`.
- [ ] Run the same command and see it pass (`database.module.spec.ts` "should create with its migrations the schema the entities describe" proves the entity matches the migration, collation included); run `pnpm ts` and `pnpm lint`.

### Task 5: Projects use cases — read, save, list keys, add keys

**Goal:** The four use cases of the spec, with every outcome and refusal code, over the port of Task 4.

**Files:**
- Create under `packages/server/src/modules/projects/`: `models/project-variables-write.model.ts`, `use-cases/read-project-variables.use-case.ts`, `use-cases/save-project-variables.use-case.ts`, `use-cases/list-variable-keys.use-case.ts`, `use-cases/add-variable-keys.use-case.ts`, `use-cases/project-variables.use-cases.spec.ts` (one spec for the four, as `project-preview.use-cases.spec.ts` does for the preview ones)
- Modify: `.../projects.module.ts` (providers and exports), `.../testing/project-preview.fixture.ts` if a fixture with `api`/`admin`/`mysql` is shared

**Interface:**
- Consumes: `IWorkspacePort.listProjectFolders`, `IProjectVariablesPort`, Task 2 rules (`variableKeyProblem`, `variableIssues`, `compareVariableKeys`), Task 4 util.
- Produces:
  ```ts
  export type ProjectVariablesWrite =
    | { readonly outcome: 'saved'; readonly services: readonly ServiceVariables[]; readonly revision: string }
    | { readonly outcome: 'invalid'; readonly issues: readonly ProjectVariableIssue[] }
    | { readonly outcome: 'conflict'; readonly services: readonly ServiceVariables[]; readonly revision: string }
    | ({ readonly outcome: 'refused' } & Failure);
  ReadProjectVariablesUseCase.execute(project): Promise<({ ok: true; services: readonly ServiceVariables[]; revision: string }) | Refused>
  SaveProjectVariablesUseCase.execute({ project, revision, services, commandBytes }): Promise<ProjectVariablesWrite>
  ListVariableKeysUseCase.execute(project): Promise<({ ok: true; services: readonly ServiceVariableKeys[]; missing: boolean }) | Refused>
  AddVariableKeysUseCase.execute({ project, service, keys }): Promise<({ ok: true; keys: readonly ServiceVariableKeys['keys'][number][] }) | Refused>
  ```
  Order of checks in save, as the preview write: unknown project (`preview.unknownProject`) and no recorded preview (`projectVariables.noRecordedPreview`) are `refused`; a revision or a service set (names and order) that differs from the visible one is `conflict` with the latest; any rule broken is `invalid` with every issue; an identical set is `saved` with the current revision and no `change`. Add: unknown project, no recorded preview, unknown service (`projectVariables.unknownService`), an invalid or reserved key (first in request order, with its code) refuse and write nothing; keys already stored (ignoring case) and later spellings in the same request are skipped; nothing new means no `change`. Rows of a service saved with an empty value stay stored with `''`. The save input also carries `commandBytes: number` (what the web service measured with `saveCommandBytes`); a save over the limit is `invalid` with the `saveTooLargeIssue`, checked with the other rules after the conflict check. An add that would take the service past `MAX_VARIABLES_PER_SERVICE` keys is refused with `projectVariables.tooManyKeys` and writes nothing.
- Test cases: TC-1, TC-2, TC-3, TC-4, TC-5, TC-6, TC-7, TC-9, TC-21, TC-22, TC-25, TC-26, TC-27, TC-28, TC-29, TC-43, TC-44, TC-45, TC-46, TC-52, TC-53, TC-55, TC-59, TC-63, TC-64

**Steps:**
- [ ] Write the failing spec over `StubWorkspacePort`, `StubProjectPreviewPort` and `StubProjectVariablesPort` with a preview of `api` (depends on `mysql`), `admin` and `mysql`:
  - read: visible services in recorded order, keys by key order, the revision; a project with no recorded preview and an unknown project are refused with their codes.
  - save: stores keys and values (a three-line value keeps its lines; an empty value stays stored); an edit and a delete persist; `Token` and `TOKEN` on one service are `invalid` with `duplicateKey` and the same on `api` and `admin` saves; `1BAD-KEY`, a 129-character key, each reserved key in both spellings are `invalid` with the right code at the field path; NUL and `\u0007` values are `invalid` and tab/LF/CR save; 65 keys are `invalid` and 64 save; a stale revision and a service set differing from the recorded one (preview recorded again without `mysql`) are `conflict` with the latest set and revision and nothing written; with `mysql` hidden a save of `api` keeps the rows stored under `mysql` and they return when `mysql` is recorded again; an identical save returns `saved` and the stub records no `change` and notifies nobody; recording the same preview again leaves the rows and the revision of the variables unchanged; a recording that drops and renames services many times leaves every row stored (the use cases have no delete path).
  - list: keys and `hasValue`, `missing` true while a visible key has `''`, a hidden service's keys are left out; no value text appears in the result (serialize it and search).
  - add: adds missing keys with `''`, answers the service's resulting keys; `['api_secret', 'API_SECRET']` over a stored `API_SECRET` changes nothing; `['Token', 'TOKEN', 'token']` adds one key spelled `Token`; `['PORT']`, `['ARC_X']`, `['pwd']`, `['bad-key']` and `['OK_KEY', 'PORT']` are refused with the code and `OK_KEY` is not added; unknown service and unknown project are refused; no recorded preview is refused with `projectVariables.noRecordedPreview` and nothing stored; adding keys without a value notifies the port listeners (the marker needs it) and adding existing keys does not.
  - a save with `commandBytes` of 196,608 saves and one byte more is `invalid` with `saveTooLarge` (no field path) and writes nothing; an add of one new key to a service holding 64 keys is refused with `tooManyKeys`, and `['OK_KEY', 'NEW_KEY']` on a service holding 63 keys adds neither.
  - each distinct refusal and issue code from the TC-63 list is produced by one of the cases above.
- [ ] Run: `pnpm exec rstest run packages/server/src/modules/projects/use-cases/project-variables.use-cases.spec.ts` and see it fail.
- [ ] Implement the four use cases and the model; each does its read-check-write inside a single `IProjectVariablesPort.update` (save and add) so nothing is written between the read and the write.
- [ ] Run it again to pass; run `pnpm ts` and `pnpm lint`.

### Task 6: Preview processes receive the service's variables

**Goal:** Every process a service runs (cleanup, prepare, command, bundled build) gets that service's non-empty variables, setup steps get none, the shell adapter merges them under ARC's own variables, and the values come from a per-project snapshot of `PreviewRunsService`.

**Files:**
- Modify under `packages/server/src/modules/preview/`: `ports/preview-process.port.ts`, `adapters/shell-preview-process.adapter.ts` (+ spec), `services/run-to-end.ts`, `services/preview-setup.ts`, `services/bundle-build.ts` (+ `bundle-build.spec.ts`), `services/service-run.ts` (+ `service-run.spec.ts`), `services/preview-run.ts` (+ `preview-run.spec.ts`), `services/preview-runs.service.ts` (+ `preview-runs.service.spec.ts`), `testing/create-preview-kit.ts`, `preview.module.ts` (no new provider; the port comes from `ProjectsModule`), and every spec that builds `PreviewRunsService` positionally (`orchestrator/use-cases/run-agent-requests.use-case.spec.ts` at its two constructions, `preview-runs.service.spec.ts`)

**Interface:**
- Consumes: `IProjectVariablesPort.all` and `onChange` (Task 4), `StubProjectVariablesPort`.
- Produces:
  - `PreviewProcessOptions.variables: Readonly<Record<string, string>>` (required; the JSDoc: the service's variables with a value, set under ARC's own).
  - `runToEnd(..., { variables })` (required) passes it to `processes.start`; `PreviewSetup.runStep` passes `variables: {}`; `BundleBuildContext.variables: Readonly<Record<string, string>>` passed to the build's `runToEnd`.
  - `ShellPreviewProcessAdapter.start` builds `env: { ...options.variables, HOST, ARC_PREVIEW_NAME, ...PORT, ...ARC_PORT_*, BROWSER, FORCE_COLOR, NO_COLOR }` so ARC's keys win.
  - `ServiceRun.passedVariables?: Readonly<Record<string, string>>`, cleared by `restart()`.
  - `PreviewRunDependencies.variables: (service: string) => Readonly<Record<string, string>>`; `PreviewRun` records `run.passedVariables = this.deps.variables(name)` right before it starts each of the four processes and passes that object.
  - `PreviewRunsService` constructor gets a last parameter `@Inject(IProjectVariablesPort) private readonly variablesPort: IProjectVariablesPort`; `start` loads the project's snapshot (once per project, concurrent starts share the promise) before creating a run; `variablesOf(project, service)` answers the snapshot's non-empty values of the service (empty values are not passed). The snapshot also holds every stored value of the project, hidden services included (used by Task 9). Task folders use the values of their project (same project and service). Variables are not part of `PreviewRunOptions.preview` or of the run's `definition`.
  - `createPreviewKit` returns `variablesPort: StubProjectVariablesPort`.
- Test cases: TC-11, TC-13, TC-14, TC-15, TC-16, TC-17, TC-19

**Steps:**
- [ ] Write failing tests: shell adapter spec (the `spawn` options' `env` holds the variables, `PORT`/`HOST`/`ARC_PORT_API`/`ARC_PREVIEW_NAME` win over a variable of the same name given in `variables`, an empty `variables` adds nothing); `bundle-build.spec.ts` (the build process options carry `context.variables`); `preview-run.spec.ts` (cleanup, prepare and command processes of `api` carry its values and `admin`/`mysql` do not receive them; a setup step process has `variables: {}`; a key with value `''` is not in the options; the bundled build carries the values; `ServiceRun.passedVariables` equals what was passed and is cleared on a new start; changing the dependency's `variables` function does not alter a definition equality); `preview-runs.service.spec.ts` (the first `start` loads the port once, a second project loads its own, a task folder's run passes the project's values, a start with the snapshot absent in the port passes `{}`); update `service-run.spec.ts`.
- [ ] Run: `pnpm exec rstest run packages/server/src/modules/preview` and see them fail.
- [ ] Implement in the order port options → `runToEnd` → setup → bundle → `ServiceRun` → `PreviewRun` → adapter → `PreviewRunsService` snapshot; update the positional constructions in the specs and the kit.
- [ ] Run the same command and see it pass, then `pnpm exec rstest run packages/server/src/modules/orchestrator/use-cases/run-agent-requests.use-case.spec.ts`; run `pnpm ts` and `pnpm lint`.

### Task 7: A process start failure carries only the error code

**Goal:** Every report of a failure to start a process, and everything derived from it, shows only the error's `code` when it is a string and `UNKNOWN` otherwise, never the error message. The port-allocation use of `preview.startFailed` (`preview-run.ts` line ~374) keeps its current detail.

**Files:**
- Modify: `packages/server/src/modules/preview/services/preview-run.ts` (the process start at line ~391), `.../services/run-to-end.ts`, `.../adapters/shell-preview-process.adapter.ts` (+ spec), `.../utils/preview-run.util.ts` (+ spec if one exists, else cover it in `preview-run.spec.ts`), `.../services/preview-run.spec.ts`, `.../use-cases/show-preview.use-case.spec.ts`

**Interface:**
- Consumes: `messageOf('preview.startFailed', { detail })`.
- Produces: `errorCodeOf(error: unknown): string` (the error's `code` when it is a string, `'UNKNOWN'` otherwise), used by the process start in `preview-run.ts`, by the catch of `runToEnd` (the log line is `errorCodeOf(error)`) and by the adapter's `error`-event output (`errorCodeOf(error)` and a newline).
- Test cases: TC-38, TC-54

**Steps:**
- [ ] Write failing tests: `processes.start` throwing `Object.assign(new Error('spawn E2BIG with s3cret-value'), { code: 'E2BIG' })` makes the service `failed` with `error` containing `E2BIG` and not the raw message or `s3cret-value`; the `onFailure` text handed to the runs service (`[Preview Failed]` line, spy on `Logger.prototype.warn`) holds only the code; `ShowPreviewUseCase` returns `Service "api": ...` with the code only; the failure text of an agent request derived from it (`[Agent Request Failed]` path of `RunAgentRequestsUseCase.runPreviewShow`) holds only the code; a thrown error with no string `code` reports `UNKNOWN`; a start that throws inside `runToEnd` (setup step, cleanup, prepare, build) writes only the code to its log; the adapter's child `error` event writes only its code (or `UNKNOWN`) to the output, never `error.message`; a port allocation failure still reports its own message.
- [ ] Run: `pnpm exec rstest run packages/server/src/modules/preview/services/preview-run.spec.ts packages/server/src/modules/preview/adapters/shell-preview-process.adapter.spec.ts packages/server/src/modules/preview/use-cases/show-preview.use-case.spec.ts` and see them fail.
- [ ] Implement `errorCodeOf` and use it at the three places above; leave the port allocation as is.
- [ ] Run again to pass; `pnpm ts` and `pnpm lint`.

### Task 8: Saving restarts only what changed

**Goal:** A save relaunches, in every active run of the project, the services whose passed set changed, by the rules of "Restart on save", and rebuilds bundled ones.

**Files:**
- Create: `packages/server/src/modules/preview/services/preview-variables-changes.service.ts` (+ `.spec.ts`)
- Modify: `.../services/preview-runs.service.ts` (+ spec), `.../services/preview-run.ts` (+ spec), `.../preview.module.ts` (provider)

**Interface:**
- Consumes: Task 6 snapshot, `ServiceRun.passedVariables`, `IProjectVariablesPort.onChange`, existing `launch`.
- Produces: `PreviewVariablesChangesService` (`OnModuleInit`, `OnModuleDestroy`, mirrors `PreviewChangesService`: subscribes in `onModuleInit`, logs `preview_variables_apply_failed: <project>` with the error code only); `PreviewRunsService.applyVariables(project: string): Promise<void>` (reloads the snapshot, then `applyVariables` of the run of every entry of the project, project folder and task folders, both modes); `PreviewRun.applyVariables(): void`: for each service run with a record that differs from `deps.variables(name)` (deep equality): `failed` stays failed; dev `waiting`/`starting`/`running` calls `launch(run)`; bundled `running` builds again (generation bumped, as `rebuild` does) and bundled `starting` (building) ends its build process then builds again; a run with no record (not yet started) is left alone since it reads the fresh values at its start.
- Test cases: TC-16, TC-20, TC-21, TC-22, TC-23, TC-24, TC-57

**Steps:**
- [ ] Write failing tests with `createPreviewKit`: with `api`, `mysql` and `admin` running in the project folder and in a task folder, saving a different `API_SECRET` through the stub port restarts `api` in both runs (a new started process, the old one stopped) while `mysql` and `admin` processes are untouched; a save that changes nothing passed (same text, a new key with `''`, a hidden service's key) restarts nothing; setting a value to `''` and back restarts `api` each time; filling an empty key restarts and passes the new value (the process options show it); a service `starting` in `prepare` relaunches; a `failed` `api` and a failed bundled build stay failed and a retry starts with the new values; bundled `running` and `starting` rebuild with the new value and a dev run of the same project restarts without a build; `PreviewVariablesChangesService` calls `applyVariables(project)` on the port's `onChange`, unsubscribes on destroy and logs a rejection without the raw message; the preview `definition` is untouched (no `changed` stop).
- [ ] Run: `pnpm exec rstest run packages/server/src/modules/preview` and see them fail.
- [ ] Implement and register the provider.
- [ ] Run again to pass; `pnpm ts` and `pnpm lint`.

### Task 9: Masking in every output log

**Goal:** Every output log of a run masks every stored value of the project, hidden services included, as `•••`, and masks again with a `reset` when values change.

**Files:**
- Create: `packages/server/src/modules/preview/services/output-masker.ts` (+ `output-masker.spec.ts`)
- Modify: `.../services/output-log.ts` (+ spec), `.../services/setup-progress.ts`, `.../services/preview-setup.ts`, `.../services/service-run.ts`, `.../services/preview-run.ts`, `.../services/preview-runs.service.ts`, `.../services/preview-output.service.spec.ts`, `.../services/service-run.spec.ts`, `.../use-cases/show-preview.use-case.spec.ts`, `.../use-cases/watch-preview-output.use-case.spec.ts`

**Interface:**
- Consumes: the snapshot of Task 6 (all values of the project), `applyVariables` of Task 8.
- Produces:
  ```ts
  export const MASK = '•••';
  export class OutputMasker {
    /** Takes the values to hide; a value, or each line of a multi-line value, is trimmed and masked (the trimmed text) when its JavaScript string length is over 4. */
    replace(values: Iterable<string>): void;
    mask(line: string): string; // substring, longest first
  }
  ```
  `new OutputLog(masker: OutputMasker)` (required); `OutputLog.keep()` masks after `cleanLine` and before the per-line byte cap; `OutputLog.remask(): void` masks the kept lines again and emits `reset`. `SetupProgress`, `PreviewSetup` options, `ServiceRun` and `PreviewRunDependencies` take the masker of the project (`PreviewRunsService` keeps one per project, updated from the snapshot on load and on `applyVariables`, which then calls `PreviewRun.remask()` before `applyVariables`).
- Test cases: TC-33, TC-34, TC-35, TC-36, TC-37, TC-56, TC-66

**Steps:**
- [ ] Write failing tests: `output-masker.spec.ts` (a 5-character value is masked, `on`, `1`, `true` and `abc` are not, `' abcde '` is masked as `abcde` with its surrounding spaces kept, `'  abcd  '` is not masked, the length is the UTF-16 length (three astral characters count 6 and are masked), longest first when one value contains another, a multi-line value masks each trimmed line over 4 characters and not `{` or `}`, empty input masks nothing); `output-log.spec.ts` (a value in the middle of a line is masked; masking happens after ANSI removal and before the cap: a line longer than the cap whose value straddles the cut shows `•••` and no part of the value; `remask` masks a kept line that held the new value, emits `reset`, readers see the masked lines); `preview-runs.service.spec.ts` with the kit (a printed `s3cret-value` of `api` reaches `PreviewOutputService.snapshot` and a `watch` listener as `•••`; the value of `mysql` hidden from the recorded preview is masked in `api`'s output; `FLAG=on`, `N=1`, `T=true`, `SHORT=abc` stay and `FIVE=abcde` is masked; the three-line value masks `"key": "abcdef123456"` only; changing the value to `other-secret` sends the readers a `reset`, the kept lines mask the new value and a later print of the old and the new value is masked as the stored set says); `show-preview.use-case.spec.ts` (a failing `api` that printed its value answers a failure output with `•••` and not the value); setup step output of the shared setup is masked.
- [ ] Run: `pnpm exec rstest run packages/server/src/modules/preview` and see them fail.
- [ ] Implement and update every `new OutputLog()` call site (`setup-progress.ts`, `service-run.ts`, specs) to pass a masker.
- [ ] Run again to pass; `pnpm ts` and `pnpm lint`.

### Task 10: Web channel — commands, answers and the value-free broadcast

**Goal:** The web channel answers `project.variables.get`, `.keys` and `.save` to the requester, broadcasts `project.variables.changed { project, missing }` on every change, and logs the save by type only.

**Files:**
- Create: `packages/server/src/modules/web/services/web-project-variables.service.ts` (+ `.spec.ts`)
- Modify: `packages/server/src/modules/web/handlers/web-connection.handler.ts` (+ spec: route, `LOGGED_COMMANDS` gets `'project.variables.save'`), `packages/server/src/modules/web/web.module.ts`

**Interface:**
- Consumes: Task 5 use cases, `IProjectVariablesPort.onChange`, `WebConnectionRegistryService.broadcast`, `reasonFrom`.
- Produces: `WebProjectVariablesService` (`OnModuleInit`/`OnModuleDestroy`): `handle(connection, command)` sends `project.variables` (get), `project.variables.keyList` (keys) or `project.variables.result` (save, and a refused get or keys) to the requester alone; the `onChange` listener computes `missing` through `ListVariableKeysUseCase` (`false` when it refuses) and broadcasts `project.variables.changed`. The handler routes the three commands to it.
- Test cases: TC-1, TC-4, TC-12, TC-38, TC-61, TC-63

**Steps:**
- [ ] Write failing tests (pattern of `web-project-preview.service.spec.ts`, over `FakeClientConnection`, the stubs of Task 5 and a fake registry): get answers services and revision; a refused get (no recorded preview) answers `project.variables.result` with the code; keys answers keys and `hasValue` with no value text anywhere in the serialized message; each save outcome maps one to one onto the result; the save passes `commandBytes: saveCommandBytes(command)` to the use case and a command over the limit answers `invalid` with the save-too-large issue; a save that changes rows broadcasts `changed` with `missing` and no values (serialize and search), and a save with no change broadcasts nothing; adding a key without a value broadcasts `missing: true`; filling it broadcasts `missing: false`; the answer goes only to the requester; the handler spec logs `[Command] project.variables.save` and no other text of the command (spy on `Logger.prototype.log` and assert the value is in no call).
- [ ] Run: `pnpm exec rstest run packages/server/src/modules/web` and see them fail.
- [ ] Implement, register in `WebModule` (`ProjectsModule` is already imported) and route.
- [ ] Run again to pass; `pnpm ts` and `pnpm lint`.

### Task 11: Agent tools and tags — `project_get_variables`, `project_add_variables`

**Goal:** Roles with `projectAccess.setPreview` get both operations on the tools and the tags interfaces, with the results and refusals (reason and `code`) of the use cases, and no way to delete, set or read values.

**Files:**
- Modify under `packages/server/src/modules/orchestrator/`: `constants/agent-tools.constant.ts`, `models/agent-request.model.ts`, `services/agent-tool-request.service.ts`, `services/agent-request-parser.service.ts` (+ spec), `services/agent-tool-catalog.service.ts` (+ spec), `use-cases/run-agent-requests.use-case.ts` (+ spec; constructor gets the two use cases last; update the positional constructions in `run-agent-requests.use-case.spec.ts`, `run-agent-tool.use-case.spec.ts`, `execute-agent-turn.use-case.spec.ts`, `agent-tools.service.spec.ts`), `use-cases/run-agent-tool.use-case.spec.ts`
- Create: `utils/project-variables-text.util.ts` (+ spec)

**Interface:**
- Consumes: `ListVariableKeysUseCase`, `AddVariableKeysUseCase` (exported by `ProjectsModule`, which `OrchestratorModule` imports), `IAgentRegistryPort.getProjectAccess(role).setPreview`.
- Produces: tool names `project_get_variables` (`{ project }`) and `project_add_variables` (`{ project, service, keys }`, all required, `keys` through the existing `stringList`), placed after `project_set_preview`; requests `{ kind: 'project_get_variables'; project: string }` and `{ kind: 'project_add_variables'; project: string; service: string; keys: readonly string[] }`; tags `<project_get_variables project="..."/>` and `<project_add_variables project="..." service="..." keys="A,B"/>` (self-closing, no body); results text from `variablesListText(project, services)` and `refusalText(failure)` (the refusal's English reason followed by its code); an access failure reads `You cannot read project variables.` / `You cannot add project variables.`; neither request kind is in `ANSWER_REQUESTS` (the agent reads their results).
- Test cases: TC-25, TC-26, TC-27, TC-28, TC-29, TC-30, TC-31, TC-32, TC-38, TC-59, TC-63, TC-64

**Steps:**
- [ ] Write failing tests: catalog (`tools('TECH_LEAD')` ends `project_get_preview`, `project_set_preview`, `project_get_variables`, `project_add_variables`, `preview_show`; CEO and every other role have neither; the input schema properties are exactly `['project']` and `['project', 'service', 'keys']` with no value or removal property); parser (self-closing tags parse, `keys="A, B"` splits, a missing attribute is an `invalid` request naming the tag, the tags inside a code span are quoted markup); tool-request mapping (array and comma-separated `keys`); `run-agent-requests.use-case.spec.ts` and `run-agent-tool.use-case.spec.ts` (TL calls get: `api` lists `A` has value and `B` no value, `admin` and `mysql` list none, no value text anywhere; add: answers the resulting list, the stored key keeps its spelling for `['api_secret', 'API_SECRET']`, `['Token', 'TOKEN', 'token']` adds one, the invalid and reserved lists of the case are refused with reason and code and add nothing, unknown project or service refused, no recorded preview refused with `projectVariables.noRecordedPreview` for both calls, a role without access is refused, the same results through the tags and the tools interface).; an add that takes the service past 64 keys is refused with the `projectVariables.tooManyKeys` code and nothing is added (all-or-nothing)
- [ ] Run: `pnpm exec rstest run packages/server/src/modules/orchestrator` and see them fail.
- [ ] Implement.
- [ ] Run again to pass, then `pnpm exec rstest run packages/server/src/modules/agent-definitions`; `pnpm ts` and `pnpm lint`.

### Task 12: Agent guidance — skill and CEO prompt

**Goal:** The Tech Lead's `project-preview` skill and the CEO prompt carry the new flow in both interface readings, and the old credentials rule is gone.

**Files:**
- Modify: `packages/server/src/modules/agent-definitions/skills/project-preview.skill.ts`, `.../prompts/ceo.prompt.ts` (+ `ceo.prompt.spec.ts`)
- Create: `.../skills/project-preview.skill.spec.ts`
- Check only: `.../constants/built-in-skills.constant.spec.ts` (the tools reading must stay no longer than the tags reading), `.../skills/running-the-app.skill.ts:14` and `.../prompts/ceo.prompt.ts:77` (keep their text about the project's `.env`)

**Interface:**
- Consumes: `skillContext()` fixture (`agent-definitions/testing/skill-context.fixture.ts`), the tool/tag names of Task 11.
- Produces: in `project-preview.skill.ts` the bullet "Credentials of homologation or stage environments..." is removed; the "Values of One Run" bullet about assignments and the intro line about commands are rewritten (preview commands set no environment variable unless the app needs it and cannot get it from its own configuration or from what ARC sets; the exception is a dependency's port the app reads under its own name, `DB_PORT={port:mysql}`; port markers stay in commands; app defaults stay in the app's configuration, for example a `.env` copied from the example by a setup step and ignored by git); the `command` bullet says a listening service keeps `{port}` where its tool takes it (`--port {port}`, or `PORT={port}` when the app reads only `PORT`) and that `HOST=` is redundant; a section on variables: add the credentials as keys with `project_add_variables` (tags: `<project_add_variables project="..." service="..." keys="A,B"/>`) on the service that reads them, read them with `project_get_variables` (tags: `<project_get_variables project="..."/>`), tell the person in the chat to fill them in Preview → Variables and end the turn, never ask for credential values in chat nor write them to files or commands; a file generated from variables in `prepare_command` is one the project ignores (`git check-ignore`), never versioned; the `description` names variables. In `ceo.prompt.ts` the "ARC" section gets one bullet: when the Tech Lead reports keys waiting for values, tell the person to fill them in Preview → Variables and end the turn without delegating again.
- Test cases: TC-47, TC-48, TC-49, TC-50, TC-58, TC-65

**Steps:**
- [ ] Write `project-preview.skill.spec.ts` (failing), on the two readings of `buildContent(skillContext({ agentInterface }))`: both state the environment rule and the `DB_PORT={port:mysql}` exception, that port markers stay in commands and app defaults stay in the app's configuration; both state the add-keys step with the tool name on tools and the tag on tags, the chat message pointing to Preview → Variables with the end of the turn, and the ban on asking for values or writing them to files or commands; both state the `{port}` rule and the generated-file `git check-ignore` rule; neither contains the old rule (`never in a recorded command, the chat or a versioned file`, `Ask the user for the ones missing`, `Write what they answer into that ignored file`); the tools reading names no request tag.
- [ ] Add to `ceo.prompt.spec.ts` a test that the prompt holds the rule on keys waiting for values for both interfaces, and that line 77's text about the project's `.env` is still present; add a check to `running-the-app` expectations only if its spec exists (the file has none; do not add one).
- [ ] Run: `pnpm exec rstest run packages/server/src/modules/agent-definitions` and see them fail.
- [ ] Rewrite the skill and the prompt, keeping the tools reading no longer than the tags reading; the spec `built-in-skills.constant.spec.ts` ("should keep ... at most as long as on the tags interface") must pass unchanged.
- [ ] Run again to pass; `pnpm ts` and `pnpm lint`.

### Task 13: Web app — "Variables" button, dialog, marker and texts

**Goal:** The person reads, edits and saves variables in plain text, sees the attention marker, and every check and text is local, translated and memory-only.

**Files:**
- Create under `packages/web-app/src/components/preview/`: `preview-variables-editor.ts` (+ `.spec.ts`), `use-preview-variables.ts`, `use-variables-missing.ts` (+ `.spec.tsx`), `preview-variables-dialog.tsx` (+ `.spec.tsx`)
- Modify: `proxy-preview.tsx` and `tunnel-preview.tsx` (a `PreviewVariablesButton project={...}` next to `PreviewCommandsButton`, under the same `view?.configured === true` condition), `packages/web-app/src/locales/en/preview.json`, `pt/preview.json`, `es/preview.json` (a `variables` block), `locales/*/messages.json` (the nine codes, already added in Task 2) , `preview-panel.spec.tsx` / `tunnel-preview.spec.tsx` for the button

**Interface:**
- Consumes: protocol commands and events of Task 2, `variableIssues` and the limits, `useConnection`, `serverText`, `IconButton`, `Dialog` (mirror `preview-commands-dialog.tsx`, `preview-commands-editor.ts`, `use-preview-commands.ts`).
- Produces: `PreviewVariablesButton({ project })`; `variablesEditorReducer` over `{ base, draft, dirty, latest, loadFailure, saving, problem }` with actions `loaded`, `edited`, `rowAdded`, `rowRemoved`, `saving`, `saved`, `invalid`, `conflict`, `failed`, `adoptLatest`; rows keyed by a local id so deleting a row keeps the others; `usePreviewVariables(project)` sends `project.variables.get` while the connection is open, reloads on `project.variables.changed` unless a save is pending (unedited draft adopts, edited keeps its edits and offers "Load the latest"), a save answers `saved` (toast, close), `invalid`, `conflict` or `refused`; `useVariablesMissing(project)` sends `project.variables.keys`, takes `missing` from the answer and from `project.variables.changed`, never holds values. The form checks the rules with `variableIssues`, and the size with `saveCommandBytes` and `saveTooLargeIssue` on the exact command it would send, before sending and shows the issue under its field, keys without a value highlighted (`aria-invalid` is for rule issues; the highlight is its own class and text). Value fields are `Textarea` with `spellCheck={false}` and `autoComplete="off"`. Nothing is written to `localStorage` or `sessionStorage`; state lives in the dialog's hook and goes with the dialog.
- Test cases: TC-1, TC-2, TC-3, TC-4, TC-5, TC-6, TC-7, TC-8, TC-9, TC-12, TC-52, TC-53, TC-61, TC-62, TC-63

**Steps:**
- [ ] Write failing tests: reducer spec (loaded adopts when not dirty, keeps edits and offers `latest` otherwise; row add/remove/edit; `conflict` offers the latest; `adoptLatest` drops edits); dialog spec (pattern of `preview-commands-dialog.spec.tsx` with `openConversation`, `FakeServerConnection`): the button is absent until the project is `configured` and present in the proxy and the tunnel panels; one block per service with two columns; a saved `API_SECRET=s3cret-value` reopens in plain text; edit and delete send the right `project.variables.save` at the read revision; a three-line value is sent and shown with its lines; `Token` and `TOKEN` on one service, `1BAD-KEY`, a 129-character key, each reserved key (both spellings), a NUL value, a 16 KiB plus one byte value, a command whose `JSON.stringify` is one byte over 196,608 UTF-8 bytes is refused with the save-too-large issue (no field) before sending, 65 keys are refused before sending with the issue under the field (text from the locale) and nothing sent; 64 keys and a tab/LF/CR value send; a conflict answer shows the notice and "Load the latest" shows `K1=b`; a `project.variables.changed` reloads an unedited form and not an edited one; a server `invalid` issue with a `code` shows its translated text in `en`, `pt` and `es` (`initializeI18n('pt')`); the marker: `project.variables.keyList` with a key without value shows it on the button, the form highlights that key, `project.variables.changed { missing: false }` removes it, and the messages the page sent and received for the marker hold no value; value fields carry `spellcheck="false"` and `autocomplete="off"`; after closing the dialog the stores of `localStorage` and `sessionStorage` never held the value and no component state keeps it (reopen shows a fresh read). Locale parity is checked by the existing `locales.spec.ts`.
- [ ] Run: `pnpm exec rstest run packages/web-app/src/components/preview packages/web-app/src/i18n` and see them fail.
- [ ] Implement; add the `variables` texts to the three `preview.json` files (title, description, button label "Variables", attention text, column labels, add/delete row, empty-key highlight text, save, load latest, saved toast, connection closed) and keep English first.
- [ ] Run again to pass; `pnpm ts` and `pnpm lint`.

### Task 14: Final verification

**Goal:** Everything passes together.

**Files:** none.

**Steps:**
- [ ] `pnpm ts`
- [ ] `pnpm lint`
- [ ] `pnpm test:cov` (lines, statements and functions of production code at 100%; add the missing tests to the task that owns the uncovered file)
- [ ] `pnpm test:e2e` (the `DatabaseModule` factory, the web handler and the agent tool catalog changed)
- [ ] Skills in sync: compare the touched modules' skills against `git diff` (Task 1 names), then the pruning pass of comments and docs in the diff, then the `delivery-review` skill on the diff before anything is committed.

## Review focus

Failure modes the spec implies that no TC covers.

- Other sinks of raw error text outside `preview.startFailed`: `command_failed: <type>: <error.message>` of `WebConnectionHandler`, `preview_stop_failed`, `preview_listener_failed` and the new `preview_variables_apply_failed`; an error thrown while handling `project.variables.save` could carry a value (a SQLite error naming a bound parameter).
- A value printed by a process before it was stored stays in kept lines until the next change re-masks them; a value removed from the store is no longer masked in new output.
- The 4 KiB pending-line flush known limit, ANSI sequences inside a value, and values wider than the masked line after `cleanLine` (`trimEnd`): a value with trailing spaces never matches an output line.
- Race between `PreviewRunsService.start` loading the snapshot and `applyVariables` refreshing it for the same project; a save while a run starts must not start with the older set and miss the relaunch.
- The 256 KiB command cap of both transports against the 192 KiB limit plus the envelope of `project.variables.save`; a save of the limit size must still arrive.
- Variables of a service in a task folder whose project preview was recorded again while the task run was alive (the run keeps its old `definition` until stopped as `changed`).
- Agents run as the same OS user and can read a process environment: the threat model in the spec accepts it; the docs must not promise more than "ARC's own channels".
- `Token` in the store and `TOKEN` sent by the form: the save replaces rows, so the spelling changes with the save; the revision of the previous spelling no longer matches (a conflict for the other browser) by design.
- The WebRTC data channel and the Discord channel: the Discord channel has no preview; the data channel carries the same commands and the same size cap.
- `isDeepStrictEqual` stop paths (`PreviewRunsService.start`, `PreviewChangesService.stopProject`) never see variables; a future change that adds them to `ProjectPreview` would silently stop runs.
