# Preview service variables — design

- Date: 2026-12-19
- Status: draft, not committed

## Context and problem

The Tech Lead (TL) makes a project's preview run. When a service needs credentials (reCAPTCHA, Firebase, Stripe homologation or stage keys), it asks the person to paste them in the chat and writes them to an ignored `.env`. The values end up in the conversation history (`conversation_entry`), in the agent model's context and possibly in logs.

The TL also writes many environment assignments directly in preview commands. A real example, service `api`:

```text
nvm use && if grep -q '"value"}' .env; then export FIREBASE_JSON_CONTENT="$(cat test/e2e/fixtures/fake-service-account.json)"; fi && HOST=127.0.0.1 PORT={port} DB_HOST=127.0.0.1 DB_PORT={port:mysql} DB_USER=klist DB_PASS=klist-local MONGO_HOST=127.0.0.1 MONGO_PORT={port:mongo} WS_AGENDA_DISABLE=true corepack yarn start
```

`HOST` and `PORT` are redundant: ARC already sets `PORT`, `HOST`, `ARC_PORT_<NAME>`, `ARC_PREVIEW_NAME`, `BROWSER`, `FORCE_COLOR` and `NO_COLOR` for every preview process (`packages/server/src/modules/preview/adapters/shell-preview-process.adapter.ts`). App defaults belong in the app's own configuration. Only a value the app cannot get otherwise, such as a dependency's dynamic port read under the app's own name (`DB_PORT={port:mysql}`), justifies an assignment in a command.

Injecting variables through the process environment is universal: `node --env-file`, `dotenv` (default) and Rsbuild `loadEnv` keep a variable already in the environment over the `.env` file, and most stacks let the environment override their config files (Vite, Next.js, Laravel, python-dotenv, Spring Boot relaxed binding, .NET configuration with `__` for nested keys). A project that forces its file over the environment (`dotenv` with `override: true`) is handled by the TL not putting that key in the file, or by generating the file from the environment in the service's `prepareCommand`.

## Goals and non-goals

Goals:
- Per-service environment variables for a project's preview, entered by the person in a form, stored by ARC and passed to the service's processes.
- Credentials never travel through the conversation, the agent's context or the agent's tools.
- Preview commands carry no environment assignment beyond the justified ones.

Non-goals (out of scope):
- TURN over 443 and the remote connection message (separate work).
- The Discord channel (it has no preview).
- Chat messages already logged at 100 characters (`[Message Joined]`) and full agent responses (`[Agent Response Text]`): a known limitation. The TL does not ask for credentials in chat, so none reach them through this flow.
- Backward compatibility with previews that hold credentials in commands or `.env`.

## Design

### Data and storage

- A table in `arc.sqlite` owned by the preview/projects side, with columns project, service, key, value. The primary key is (project, service, key folded to lower case). Added by a versioned migration in the `database` module; a store adapter implements its port (see the `database` skill).
- Permissions: ARC keeps the data folder (`DATA_DIR`) at mode 0700 and the database files (`arc.sqlite`, `arc.sqlite-wal`, `arc.sqlite-shm`) at 0600, tightening existing ones at startup on POSIX systems. Today the database is 0644 in a 0755 folder, readable by other local accounts, and secret settings such as `DISCORD_BOT_TOKEN` saved from the web live in it. On Windows no mode change is attempted.
- Lifecycle: variables belong to (project, service name). Recording the preview again does not change them and they are not part of the recorded preview's revision. When a recording drops or renames a service, its variables stay stored under the service name, hidden while no service has that name, and return when a service with that name reappears. Agents never delete variables, not even indirectly. ARC has no project deletion today, so such values remain stored.

### Keys and values

- A service never holds duplicate keys. Adding a key that exists changes nothing.
- A value is text, may span several lines (for example a service-account JSON). An empty value means no value.
- A key without a value when a service starts: the service starts and the key is not passed to its processes, so the app's own default applies (passing it empty would override the app's `.env` value).
- Form values are literal. Port markers (`{port}`, `{port:<name>}`) stay in commands.

### Injection into processes

Every process a service runs receives its variables: `cleanupCommand`, `prepareCommand`, `command`, and `buildCommand` in bundled mode. Setup steps receive none (they run with the user's shell environment and home configuration such as `~/.npmrc`). Task folders use the values of their project (same project and service). Form values override the user's shell environment for that service's processes; an assignment written in the command itself still wins (shell semantics). ARC's own variables (`PORT`, `HOST`, `ARC_*`, ...) are not overridable (see reserved keys).

Call sites, all through the process port options of the `preview` module:
- `packages/server/src/modules/preview/services/run-to-end.ts`: gains the variables option and passes it to the process.
- `.../preview-setup.ts`: calls `run-to-end` with no variables.
- `.../preview-run.ts`: `cleanup` (line ~308), `prepare` (~325) and the service `command` pass the service's variables.
- `.../bundle-build.ts`: the bundled `buildCommand` passes them.
- `.../adapters/shell-preview-process.adapter.ts`: merges the variables into the child environment under ARC's own variables.

Generating a config file from variables belongs in the service's `prepareCommand`.

### Restart on save

When the person saves, only the services whose passed environment changed (key set with values, empty keys excluded) restart, in every active run of the project (project folder and task folders); the others keep running. Adding a key without a value changes nothing passed and restarts nothing. Saving in bundled mode rebuilds the affected running bundled service.

### Masking

- Every output log of a run masks every value of the project's variables, applied to assembled lines before they are kept or broadcast (`packages/server/src/modules/preview/services/output-log.ts`). The web log, `preview_show` failure output and "Request a fix" all carry masked text, the developer's log view included, because "Request a fix" copies the page's lines.
- The mask is `•••`. A value is masked line by line: each of its lines, trimmed, with at least 4 characters. Shorter values or lines are not masked, so logs are not corrupted by `1`, `on`, `true`.
- The processes agents run themselves (their own shells) do not receive the values.
- Values reach the browser only in the answer to the requester's read. Change notifications carry no values. Web commands keep being logged by type only. Values never go through the logger.

### Web channel and form

Mirrors the "Preview commands" flow (`project.preview.get` / `project.preview.save` in `packages/protocol/src/client-command.ts` and `server-event.ts`, `packages/server/src/modules/web/services/web-project-preview.service.ts`, `packages/web-app/src/components/preview/preview-commands-dialog.tsx`, `preview-commands-editor.ts`).

- Read command: answers the project's services with keys and values plus a revision.
- Save command with that revision: answers `saved` (new revision), `invalid` (issues per field: invalid key, reserved key, duplicate key, value too long), `conflict` (with the latest variables and revision) or `refused`.
- Broadcast that the project's variables changed (no values): open forms reload unless edited.
- The protocol version increases (`PROTOCOL_VERSION` in `packages/protocol/src/protocol-version.ts`, 20 today).
- Panel: a second button "Variables" next to "Preview commands". It opens a form with one block per service of the recorded preview, two columns, key on the left and value on the right, add and delete row, multi-line values. The person (a developer) sees and edits keys and values in plain text; nothing is masked for them.
- Attention marker: while any key of the shown project's services has no value, the "Variables" button shows an attention marker. In the form, keys without a value are highlighted; the person fills or deletes them.

### Agent tools and capabilities

- `project_get_preview`-style read: `project_get_variables { project }` answers, per service of the recorded preview, its keys and whether each has a value.
- `project_add_variables { project, service, keys }` adds missing keys without a value and answers the resulting list. An unknown project or service, and invalid or reserved keys, are refused with a reason.
- Agents cannot delete keys, set or change values, or read values.
- The same operations exist in the tags interface, following its conventions (`agent-request-parser.service.ts`, `agent-tool-request.service.ts`, `agent-tools.constant.ts`).
- Available to the roles that can use `project_get_preview` / `project_set_preview`: `tools()` in `packages/server/src/modules/orchestrator/services/agent-tool-catalog.service.ts` offers them when `projectAccess.setPreview` is true, and only the Tech Lead has `projects: { setPreview: true, showPreview: true }` (`agent-definitions/constants/initial-agents.constant.ts`). The CEO has `create` and `showPreview` only.

### Agent guidance

The current rule that the agent writes credentials to the ignored `.env` or asks for them in the chat lives in `packages/server/src/modules/agent-definitions/skills/project-preview.skill.ts` (around lines 63-73, "Values of One Run" and the check list, and the tag/tool documentation around lines 98-108), `prompts/ceo.prompt.ts:77` and `skills/running-the-app.skill.ts:14`. It is removed and replaced by:
- Preview commands set no environment variable unless the app needs it and cannot get it from its own configuration or from what ARC already sets; the usual exception is a dependency's port the app reads under its own name (`DB_PORT={port:mysql}`). App defaults stay in the app's own configuration (for example a `.env` created from the example by a setup step and ignored by git).
- Credentials are keys: add them with `project_add_variables` on the service that reads them, then tell the person in the chat to fill them in Preview → Variables and end the turn. No new question type. The agent never asks for credential values in chat and never writes them to files or commands.
- Both interface readings (tools and tags) are updated. `packages/server/src/modules/agent-definitions/constants/built-in-skills.constant.spec.ts` (lines ~122-124) requires the tools reading of a skill to be no longer than its tags reading, so the added text is written to keep that true.

### Documentation and skills to update

`.agents/skills/preview`, `projects`, `web-channel`, `agent-definitions` (references), `orchestrator` (`references/agent-tools.md`), `database`, and `docs/WEB.md`. Release notes, "Upgrading": the protocol version; previews that hold credentials in commands or `.env` need the TL to record the preview again, with the credentials moved to Variables.

### Decisions made in the design

Decisions of the designer, listed so the person can veto them:
1. Keys match `^[A-Za-z_][A-Za-z0-9_]*$`, at most 128 characters; uniqueness per service compares keys ignoring case (Windows treats environment names case-insensitively).
2. Reserved keys are refused by the form and by the agent tool: `PORT`, `HOST`, `BROWSER`, `FORCE_COLOR`, `NO_COLOR`, and any key starting with `ARC_`.
3. A value is text up to 64 KiB, may span several lines; an empty value means no value.
4. Form values override the user's shell environment for that service's processes; an assignment written in the command itself still wins.
5. Masking: the mask `•••`, line by line, trimmed lines of at least 4 characters, applied in `output-log.ts` to every value of the project's variables.
6. Values reach the browser only in the answer to the requester's read; change notifications carry no values; web commands are logged by type only; values never go through the logger.
7. Every process a service runs receives its variables (`cleanupCommand`, `prepareCommand`, `command`, and `buildCommand` in bundled mode). Task folders use the values of their project.
8. Saving variables in bundled mode rebuilds the affected running bundled service.
9. Agent tools `project_get_variables` and `project_add_variables`, their behavior and the roles that get them, as above.
10. The web channel commands, results and broadcast as above, with a revision and a protocol version increase.
11. Recording the preview again does not change the variables, and the variables are not part of the recorded preview's revision.
12. Release notes "Upgrading" text as above.
13. Out of scope items as above; the chat-logging limitation is documented.
14. The "Variables" button appears under the same condition as "Preview commands": once the target's project has a recorded preview (`view.configured === true` in `proxy-preview.tsx` and `tunnel-preview.tsx`), for the project folder and its task folders alike.
15. SQLite's unix VFS creates `-wal` and `-shm` with the permissions of the database file, so tightening `arc.sqlite` covers the files it creates later; files that already exist at startup are tightened too.
16. The `project` argument of the agent tools is the project's name, as in `project_get_preview`; an agent working in a task folder names its project, whose variables the task folder uses.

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

## Acceptance criteria and test cases

### Preconditions

- ARC is running with a project whose preview has services `api` (depends on `mysql`), `admin` (web, depends on `api`) and `mysql`.
- The web app is open on a conversation of that project with the preview panel open, on a wide window.
- A second browser is connected to the same ARC for broadcast cases.
- Where a case reads the environment of a service, the service's command prints the variable named in the case (for example `printenv API_SECRET`) to its output.

### Story 1 — Person manages a service's variables

**Acceptance criteria**
- AC-1: The panel has a "Variables" button next to "Preview commands"; it opens a form with one block per service of the recorded preview.
- AC-2: Keys and values are shown and edited in plain text, nothing masked.
- AC-3: The person can add, edit and delete rows; saving persists them.
- AC-4: A value may span several lines and keeps them.
- AC-5: While any key of the shown project's services has no value, the button shows an attention marker and the form highlights those keys; both disappear when no key lacks a value.
- AC-6: A key that does not match the key pattern or exceeds 128 characters is refused with an issue on its field.
- AC-7: A reserved key is refused with an issue on its field.
- AC-8: A key that equals another of the same service ignoring case is refused with an issue.
- AC-9: A value over 64 KiB is refused with an issue.
- AC-10: Saving over a revision changed elsewhere answers a conflict and the form offers the latest variables.
- AC-11: Saved variables survive an ARC restart.
- AC-12: A task folder's preview uses the same values as its project.
- AC-13: When variables change in another browser, an open form that has no edits reloads; one with edits keeps them.

#### TC-1 (required) — Add, save and reopen a variable · covers AC-1, AC-2, AC-3
1. On the conversation page with the preview panel, click "Variables".
2. In the block of `api`, add a row with key `API_SECRET` and value `s3cret-value`; click save.
3. Close the form and open it again.

**Expected:** one block per service (`api`, `admin`, `mysql`); the row shows `API_SECRET` and `s3cret-value` in plain text.

#### TC-2 (required) — Edit and delete rows · covers AC-3
1. With `api` holding `API_SECRET=s3cret-value`, open "Variables".
2. Change the value to `other-value` and add `FEATURE_X=on`; save.
3. Reopen the form, delete the row `FEATURE_X`; save; reopen.

**Expected:** `API_SECRET` holds `other-value`; `FEATURE_X` is gone.

#### TC-3 (required) — Multi-line value · covers AC-4
1. Open "Variables", add `FIREBASE_JSON` on `api` with a three-line JSON value; save; reopen.

**Expected:** the value shows the same three lines.

#### TC-4 (required) — Empty key marker and highlight · covers AC-5
1. Open "Variables", add the key `EMPTY_KEY` on `api` with no value; save and close.
2. Look at the "Variables" button; open the form.
3. Fill `EMPTY_KEY` with `x`; save; close.

**Expected:** after step 1 the button shows the attention marker and the form highlights `EMPTY_KEY`; after step 3 the marker and the highlight are gone. Deleting the row instead of filling it also removes both.

#### TC-5 (required) — Invalid key refused · covers AC-6
1. Open "Variables", add a row with key `1BAD-KEY`; save.
2. Replace it with a key of 129 characters; save.

**Expected:** both saves are refused, with an issue on the key field; nothing is saved.

#### TC-6 (required) — Reserved key refused · covers AC-7
1. Open "Variables", add `PORT` on `api`; save.
2. Repeat with `HOST`, `BROWSER`, `FORCE_COLOR`, `NO_COLOR`, `ARC_ANYTHING`.

**Expected:** each is refused with a reserved-key issue on its field; nothing is saved.

#### TC-7 (required) — Duplicate key ignoring case · covers AC-8
1. Open "Variables", add `Token` and `TOKEN` on the same service; save.
2. Add `TOKEN` on `admin` and `api` (one each); save.

**Expected:** step 1 is refused with a duplicate-key issue; step 2 saves (uniqueness is per service).

#### TC-8 (recommended) — Value too long · covers AC-9
1. Open "Variables", paste a value of 64 KiB plus one character into a row; save.
2. Reduce it to 64 KiB; save.

**Expected:** step 1 is refused with a value-too-long issue; step 2 saves.

#### TC-9 (required) — Conflict between two browsers · covers AC-10
1. Open the form in browser A and in browser B.
2. In B, add `K1` on `api` with value `b`; save.
3. In A (opened before B's save, with an edit), add `K2` and save.
4. In A, accept the offer to load the latest variables.

**Expected:** A's save answers a conflict, nothing of A is saved; after loading, A shows `K1=b`.

#### TC-10 (required) — Persistence across restart · covers AC-11
1. Save `API_SECRET=s3cret-value` on `api`.
2. Restart ARC; open the conversation, the preview panel and "Variables".

**Expected:** `API_SECRET=s3cret-value` is shown.

#### TC-11 (required) — Task folder uses the project's values · covers AC-12
1. Save `API_SECRET=s3cret-value` on `api`; make its command write `API_SECRET` to a file outside the log.
2. Open the preview of a task folder of the project.

**Expected:** the file written by the task folder's `api` holds `s3cret-value`.

#### TC-12 (recommended) — Broadcast reloads an unedited form · covers AC-13
1. Open the form in browsers A and B without editing.
2. In B, add `NEW_KEY` and save.
3. In A, edit a value in the form without saving, then in B add another key and save.

**Expected:** after step 2, A shows `NEW_KEY` without any action; after step 3, A keeps its edit and does not reload.

### Story 2 — Services receive their variables

**Acceptance criteria**
- AC-14: The service's `command` receives its variables.
- AC-15: Its `prepareCommand` receives them.
- AC-16: Its `cleanupCommand` receives them.
- AC-17: In bundled mode its `buildCommand` receives them.
- AC-18: Setup steps receive none.
- AC-19: A key without a value is not passed, and the app's own default applies.
- AC-20: A service does not receive another service's variables.
- AC-21: An assignment written in the command itself wins over the form's value.
- AC-22: A form value wins over the same variable in the user's shell environment.

#### TC-13 (required) — Command, prepare and cleanup see the value · covers AC-14, AC-15, AC-16
1. Save `API_SECRET=s3cret-value` on `api`; make its `command`, `prepare_command` and `cleanup_command` each print `API_SECRET` to a file outside the log.
2. Open the preview of `admin` (it starts `api`).

**Expected:** all three files hold `s3cret-value`.

#### TC-14 (required) — Bundled build sees the value · covers AC-17
1. Save `SITE_KEY=abc12345` on `admin`; make its `build_command` write `SITE_KEY` to a file.
2. Open the bundled preview of `admin`.

**Expected:** the file holds `abc12345`.

#### TC-15 (required) — Setup steps receive none · covers AC-18
1. Save `API_SECRET=s3cret-value` on `api`; make a setup step write `API_SECRET` to a file.
2. Open the preview so the setup runs.

**Expected:** the file is empty (the variable is unset in the step).

#### TC-16 (required) — Empty key is not passed; app default applies · covers AC-19
1. Give the project a `.env` with `API_SECRET=from-dotenv`, read by a dotenv that keeps the environment over the file.
2. Add the key `API_SECRET` on `api` with no value; start `api`.
3. Fill the value with `from-form`; save.

**Expected:** after step 2 `api` reads `from-dotenv` (the variable is unset, not empty); after step 3 it restarts and reads `from-form`.

#### TC-17 (required) — Another service does not receive it · covers AC-20
1. Save `API_SECRET=s3cret-value` on `api` only; make `admin` and `mysql` print `API_SECRET`.
2. Open the preview of `admin`.

**Expected:** `admin` and `mysql` print nothing for it.

#### TC-18 (recommended) — Command assignment wins · covers AC-21
1. Save `API_SECRET=from-form` on `api`; set its command to `API_SECRET=from-command printenv API_SECRET`.
2. Start `api`.

**Expected:** the service prints `from-command`.

#### TC-19 (recommended) — Form wins over the shell environment · covers AC-22
1. Export `API_SECRET=from-shell` in the user's shell startup; save `API_SECRET=from-form` on `api`.
2. Start `api`.

**Expected:** the service reads `from-form`; `mysql`, with no such key, reads `from-shell`.

### Story 3 — Saving restarts what changed

**Acceptance criteria**
- AC-23: A service whose passed environment changed restarts in every active run of the project, project folder and task folders.
- AC-24: Services whose passed environment did not change keep running.
- AC-25: A save with no effective change restarts nothing.
- AC-26: Adding a key without a value restarts nothing.
- AC-27: In bundled mode saving rebuilds the affected running bundled service.

#### TC-20 (required) — Changed service restarts, others keep running · covers AC-23, AC-24
1. Run the preview of `admin` (running `api`, `mysql`, `admin`) and of one task folder; note each process id.
2. Change `API_SECRET` on `api`; save.

**Expected:** `api` restarts in both runs; `mysql` and `admin` keep their process ids.

#### TC-21 (required) — Save without effective change · covers AC-25
1. With the previews running, open "Variables" and save without edits.
2. Change a value to the same text and save; change only the order of rows and save.

**Expected:** no service restarts.

#### TC-22 (required) — New empty key restarts nothing · covers AC-26
1. With `api` running, add the key `NEW_KEY` with no value on `api`; save.

**Expected:** `api` keeps its process id; the attention marker appears.

#### TC-23 (recommended) — Value removed and added changes the passed set · covers AC-23
1. With `api` running and `K=v` stored, set the value to empty; save.
2. Set it to `v` again; save.

**Expected:** each save restarts `api` (the key leaves, then enters the passed environment).

#### TC-24 (required) — Bundled rebuild · covers AC-27
1. Open the bundled preview of `admin`; change `SITE_KEY` on `admin`; save.

**Expected:** the bundled `admin` rebuilds with the new value; a running dev preview of the same project is not rebuilt.

### Story 4 — Agent keys

**Acceptance criteria**
- AC-28: `project_get_variables` lists, per service of the recorded preview, its keys and whether each has a value, never a value.
- AC-29: `project_add_variables` adds missing keys without value and answers the resulting list.
- AC-30: Adding a key that exists, ignoring case, changes nothing.
- AC-31: Invalid and reserved keys are refused with a reason.
- AC-32: An unknown project or service is refused with a reason.
- AC-33: No tool deletes keys, sets or changes values, or reads values.
- AC-34: The tags interface offers the same operations.
- AC-35: Only the roles that can record a preview have the tools.

#### TC-25 (required) — Get lists keys and flags · covers AC-28
1. With `api` holding `A=1234` and an empty key `B`, the TL calls `project_get_variables { project: "<project>" }`.

**Expected:** `api` lists `A` (has value) and `B` (no value); no value text appears anywhere in the answer; `admin` and `mysql` list no keys.

#### TC-26 (required) — Add keys · covers AC-29
1. The TL calls `project_add_variables { project, service: "api", keys: ["RECAPTCHA_SECRET", "STRIPE_KEY"] }`.
2. Open "Variables".

**Expected:** the answer lists the resulting keys of `api`; the form shows the two new keys, highlighted, and the button shows the attention marker; no service restarts.

#### TC-27 (required) — Add is idempotent ignoring case · covers AC-30
1. With `API_SECRET=s3cret-value` stored, call `project_add_variables` with `keys: ["api_secret", "API_SECRET"]`.

**Expected:** the stored key keeps its spelling and value; no key is added.

#### TC-28 (required) — Invalid and reserved keys refused · covers AC-31
1. Call `project_add_variables` with `keys: ["PORT"]`, then `["ARC_X"]`, then `["bad-key"]`, then `["OK_KEY", "PORT"]`.

**Expected:** each call is refused with the reason; the last adds nothing, not even `OK_KEY`.

#### TC-29 (required) — Unknown project or service refused · covers AC-32
1. Call `project_add_variables` with `service: "nope"`, then with `project: "nope"`; call `project_get_variables` with `project: "nope"`.

**Expected:** each is refused with a reason; nothing is stored.

#### TC-30 (required) — No tool deletes, sets or reads values · covers AC-33
1. List the tools the TL gets (the catalog for the role).

**Expected:** the only variable tools are `project_get_variables` and `project_add_variables`; neither accepts a value or a removal argument.

#### TC-31 (required) — Tags interface · covers AC-34
1. With an agent on the tags interface, make the get request and the add request (same arguments as TC-25 and TC-26).

**Expected:** the same answers and refusals as the tools interface.

#### TC-32 (required) — Roles · covers AC-35
1. List the tools of the TL, the CEO and every other role.

**Expected:** only the TL has both variable tools; the others have neither.

### Story 5 — Values never reach agents

**Acceptance criteria**
- AC-36: `preview_show` failure output masks every value.
- AC-37: "Request a fix" text carries masked output.
- AC-38: The web log masks every value.
- AC-39: Values or lines shorter than 4 characters (trimmed) are not masked.
- AC-40: A multi-line value is masked line by line.
- AC-41: Values are absent from the log files and from conversation entries.

#### TC-33 (required) — `preview_show` failure output · covers AC-36
1. Save `API_SECRET=s3cret-value` on `api`; make `api` print its value and exit with an error.
2. The TL calls `preview_show`.

**Expected:** the failure output holds `•••` where the value was; `s3cret-value` appears nowhere in the answer.

#### TC-34 (required) — Request a fix · covers AC-37
1. With the failing `api` of TC-33, click "Request a fix" in the web app.

**Expected:** the message sent to the agent, and its conversation entry, hold `•••` and not `s3cret-value`.

#### TC-35 (required) — Web log · covers AC-38
1. With `api` printing its value to the output, open its log in the preview panel.

**Expected:** the log shows `•••`; the value is not visible, in the developer's view too.

#### TC-36 (required) — Short values and lines not masked · covers AC-39
1. Save `FLAG=on`, `N=1`, `T=true` and `SHORT=abc` on `api`; make it print each.

**Expected:** the log shows `on`, `1`, `true` and `abc` unchanged.

#### TC-37 (required) — Multi-line value · covers AC-40
1. Save a value of lines `{`, `  "key": "abcdef123456"`, `}` on `api`; make it print the file line by line.

**Expected:** the line `"key": "abcdef123456"` is masked; the lines `{` and `}` (under 4 characters trimmed) are not.

#### TC-38 (required) — No values in log files or conversation · covers AC-41
1. Save `API_SECRET=s3cret-value`; run the preview, save a change, request a fix, and have the TL call both variable tools.
2. Search `DATA_DIR/logs` and the `conversation_entry` rows for `s3cret-value`.

**Expected:** no match. Web commands appear in the logs by type only.

### Story 6 — Storage and permissions

**Acceptance criteria**
- AC-42: Values live in the table of `arc.sqlite`.
- AC-43: After startup on POSIX the data folder is 0700 and `arc.sqlite`, `-wal` and `-shm` are 0600.
- AC-44: Looser existing modes are tightened at startup.
- AC-45: On Windows no mode change is attempted.

#### TC-39 (required) — Values in the table · covers AC-42
1. Save `API_SECRET=s3cret-value` on `api`.
2. Query the table in `arc.sqlite` with the sqlite CLI.

**Expected:** one row with the project, `api`, `API_SECRET` and `s3cret-value`.

#### TC-40 (required) — Modes after a fresh start · covers AC-43
1. Start ARC with an empty `DATA_DIR`; save a variable.
2. List the modes of `DATA_DIR` and its database files.

**Expected:** folder 0700; `arc.sqlite`, `arc.sqlite-wal` and `arc.sqlite-shm` 0600.

#### TC-41 (required) — Existing looser modes tightened · covers AC-44
1. Stop ARC; set `DATA_DIR` to 0755 and the database files to 0644.
2. Start ARC.

**Expected:** folder 0700 and files 0600.

#### TC-42 (recommended) — Windows · covers AC-45
1. Start ARC on Windows.

**Expected:** ARC starts; no mode change is attempted and no error is logged.

### Story 7 — Recording again keeps variables

**Acceptance criteria**
- AC-46: Recording the preview again does not change the variables, and they are not part of its revision.
- AC-47: Variables of a removed or renamed service are hidden while no service has that name.
- AC-48: They are restored when a service with that name reappears.
- AC-49: Agents cannot remove variables, even indirectly.

#### TC-43 (required) — Recording keeps values and revision · covers AC-46
1. Note the preview revision; save `API_SECRET=s3cret-value` on `api`; read the revision again.
2. The TL records the same preview again with `project_set_preview`.

**Expected:** saving variables does not change the preview revision; after recording, `API_SECRET` still holds its value.

#### TC-44 (required) — Removed service hides, reappearing restores · covers AC-47, AC-48
1. Save `K=v` on `api`; the TL records the preview without `api` (and without services that depend on it).
2. Open "Variables"; then record the preview with `api` again; open "Variables".

**Expected:** after step 1 no block shows `K`; after step 2 `api` shows `K=v`.

#### TC-45 (recommended) — Renamed service · covers AC-47, AC-48
1. Rename `api` to `backend` in the recorded preview.
2. Add a key `Z` on `backend`; rename back to `api`.

**Expected:** `backend` shows only `Z` and none of `api`'s keys; after the rename back `api` shows its earlier keys, and `backend`'s keys are hidden.

#### TC-46 (required) — No indirect removal · covers AC-49
1. Record the preview many times (remove all services, record with new names, record the original).
2. Query the table.

**Expected:** every row saved by the person is still stored; no agent operation removed any.

### Story 8 — Agent guidance

**Acceptance criteria**
- AC-50: The TL's skill says preview commands set no environment variable except the justified ones, and keeps app defaults in the app's configuration.
- AC-51: It says to add credentials as keys with `project_add_variables` on the service that reads them, then tell the person in the chat to fill them in Preview → Variables and end the turn.
- AC-52: It says never to ask for credential values in chat, nor write them to files or commands.
- AC-53: The earlier rule (agent writes credentials to the ignored `.env`, asks for them in chat) is absent from every skill and prompt.
- AC-54: The tools reading of the skill is no longer than its tags reading.

#### TC-47 (required) — Environment in commands rule · covers AC-50
1. Read the `project-preview` skill in the tools and the tags readings.

**Expected:** both state the rule and the `DB_PORT={port:mysql}` exception, that port markers stay in commands, and that app defaults stay in the app's own configuration.

#### TC-48 (required) — Credentials flow text · covers AC-51, AC-52
1. Read the same readings.

**Expected:** both state the add-keys step (with the tool or tag name of the reading), the chat message pointing to Preview → Variables with the end of the turn, and the ban on asking for values or writing them to files or commands.

#### TC-49 (required) — Old rule removed · covers AC-53
1. Search `project-preview.skill.ts`, `prompts/ceo.prompt.ts`, `skills/running-the-app.skill.ts` and the TL prompt for the old rule (credentials in `.env`, asking for them in chat).

**Expected:** no occurrence.

#### TC-50 (required) — Tools reading not longer than tags · covers AC-54
1. Run the spec `built-in-skills.constant.spec.ts`.

**Expected:** it passes, including "should keep ... at most as long as on the tags interface".

#### TC-51 (recommended) — End-to-end TL behavior · covers AC-50, AC-51, AC-52
1. Ask the TL, in a conversation, to make a preview run for a project whose service needs a reCAPTCHA secret.
2. Read its tool calls and chat messages.

**Expected:** it adds the key with `project_add_variables`, asks the person to fill it in Preview → Variables, and ends its turn; it never asks for the value, writes no credential to a file or command, and its commands carry no redundant `HOST`/`PORT`.

## Open

None.
