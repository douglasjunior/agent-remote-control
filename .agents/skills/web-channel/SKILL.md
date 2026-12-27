---
name: web-channel
description: >
  Web interface channel: the IClientTransportPort WebSocket transport, access token and origin
  check, authenticated connections, web conversations (store, history, entry mapping, turn state),
  stateless agent configuration and squads, structured question answers, the artifacts.* commands of each conversation board, the skills.* commands, the combined local and remote transports, agent CLI login
  (auth.* commands and events), the settings.* commands, uploads, file search, /health and the WEB_* variables. Use when working with the web module, WebSocket connections, the
  access token, web conversations or the settings commands.
---

# Web channel

> **Maintaining this skill**
>
> Update this document whenever any rule described here changes. The criterion is not
> *which* rule — it is the nature of the change: a transport, authentication, origin or
> serving rule changed → update; a technical refactor that preserves the described behavior →
> leave it alone.

The `WebModule` lives in `packages/server/src/modules/web/`. Anyone who can talk to its socket runs
agents with full autonomy on the host, so every rule below exists to keep that socket reachable only
by the owner. The message contract is the `@agent-remote-control/protocol` package.

## Transport port

- `IClientTransportPort` (`onConnection`) and `IClientConnection` (`send`, `onMessage`, `onClose`,
  `close`, and what the settings checks read: `crossOrigin`, `fromNetwork`, `viaRemote`) hide the technology. `WebModule` binds the port to `CombinedClientTransportAdapter`, which hands the
  connections of `WsClientTransportAdapter` (local) and of the remote module's WebRTC data channels alike, so every
  rule below applies to both.
- `onMessage` delivers parsed JSON, or the raw value when the payload is not JSON (`parseJsonMessage`). The transport
  only serializes `ServerEvent`; validating commands belongs to the handler through `parseClientCommand`.
- `WsClientTransportAdapter` uses `ws` with `WebSocketServer({ noServer: true })` attached to the
  `upgrade` event of the Nest HTTP server. It accepts the path `/ws` only and destroys the socket of any
  other upgrade. The path is what comes before `?` in the request line: `new URL` throws on one such as `//`, and an
  exception in the `upgrade` listener ends the process. Every socket gets an `error` listener for the same reason: `ws`
  reports a frame it refuses that way. It enforces a 256 KiB payload limit and closes the server on module destroy.
- A data channel carries no close code: a connection refused by the auth gate reads `auth.failed`, sent before the close.

## Origin check

- The upgrade is accepted when the `Origin` host equals the request `Host`, or when the origin is listed
  in the `WEB_ALLOWED_ORIGINS` setting (comma-separated, compared without a trailing slash, set only by its environment
  variable), read on every upgrade.
- A missing or malformed `Origin` is rejected. Rejection answers `403` and destroys the socket.
- When the web app reaches the server directly (no proxy), its origin goes in `WEB_ALLOWED_ORIGINS`. The desktop app's
  renderer is one: the app passes `app://arc` (and the dev server's origin in development) through the variable. The
  setting takes `scheme://host` origins of any scheme, and a change from a page whose origin is one of them must keep it.

## Access token and auth gate

- `AccessTokenService` (module `access-token`, imported by the web and remote modules) takes the token from
  `WEB_ACCESS_TOKEN`, otherwise from `<DATA_DIR>/web/access-token`, read in `onModuleInit` and generated once with
  `randomBytes(24).toString('base64url')` and file mode `0o600` under the file's lock, so hosts that start together on
  one `DATA_DIR` share one token. `token()` returns it and throws before the module starts; `verify` compares with
  `timingSafeEqual` and returns false on a length mismatch.
- The token reaches the operator only through the terminal banner of the way in (`way-in` module: `WayInService`), the `ready` message to the app that supervises the server (`HostSupervisorService`), the links of remote access, and the LAN links of `lan.access`, answered only to a connection on the server's machine. It is never logged.
- `WebConnectionHandler` waits at most 5 s for an `auth` command on each connection. A wrong token, any
  other first command or a timeout sends `auth.failed` and closes with code `4401`. Commands from a
  connection that has not authenticated are never routed.
- A correct token sends `auth.ok`, then `upload.limits { maxBytes, maxAttachments }` (`WebUploadLimitsService`, from
  `WEB_UPLOAD_MAX_MB` and `WEB_MAX_ATTACHMENTS`, broadcast again whenever either changes), and registers the connection
  in `WebConnectionRegistryService`, which removes it on close and offers `broadcast(event)`. It also sends `speech.status`
  (see the `speech-to-text` skill: the setup, the device and the platform), and `WebSpeechService`
  broadcasts it again on each change of the speech setup. Once the read of the user's shell in flight ends
  (`IUserShellPort.settled()`), `WebShellStatusService` sends `shell.status { problem }`: `null`, or the `shell` and
  the `reason` (`unsupported`, `failed`, `timedOut` with its `seconds`) the commands run without its functions and
  aliases, and broadcasts it again when a later read (`IUserShellPort.onRead`) changes it.
- Invalid commands from an authenticated connection answer an `error` event.
- `ping` from an authenticated connection answers `pong`; the web app drops a connection that stops answering.

## Conversations

- Ids are `web-<randomUUID()>` so they never collide with Discord ids in the shared session store. The web
  channel owns its history through `IConversationStorePort`; Discord keeps its own.
- `WebConnectionHandler` routes authenticated commands. `conversation.list`, `conversation.history` and
  `conversation.entries` answer the requester only; `conversation.create` answers the requester with `conversation.created` and
  tells no one else.
- A draft is a conversation flagged `draft` (the `conversation.draft` column): only `conversation.create { requestId, draft: true }`,
  which the home screen sends for the attachments of a first message and for the conversation its first message creates (so a message held back and then abandoned leaves nothing listed), sets it. `IConversationStorePort.list` leaves a
  flagged draft out and `WebConversationEventsService.publishConversation` (async, awaited by its callers) broadcasts
  nothing for it, so every device shows the same list. A conversation made without the flag, as the "New conversation"
  button does, is listed at once, with or without a message. `SendConversationMessageUseCase` clears the flag
  (`clearDraft`, one atomic statement) once the conversation is configured and before it reads the uploads, so the first
  message's `conversation.updated` makes the conversation appear everywhere; a conversation `clearDraft` no longer finds
  gets an error notice.
  `conversation.discard { conversationId }` (`DiscardDraftConversationUseCase.execute`, handled before the
  unknown-conversation check, no event answers) deletes a draft only for the connection that created it
  (`WebDraftOwnersService`, in memory, released when the connection closes) with its `.arc-uploads/<id>` directory
  (`IWorkspaceUploadPort.removeDirectory`; a failure is logged and the discard goes on). `deleteDraft` is one statement
  that deletes only a flagged row with no `agent_settings`, `session`, `artifact`, `open_work` or `preview_choice` rows, so a discard and
  a first message racing end with exactly one winner. `SweepAbandonedDraftsUseCase` calls `discard` at start for the
  drafts `draftsCreatedBefore` finds among those created more than 24 hours ago, and goes on when one fails.
- `conversation.rename { conversationId, title }` (`RenameConversationUseCase`, title trimmed, up to
  `MAX_CONVERSATION_TITLE_LENGTH`) and `conversation.archive { conversationId, archived }`
  (`ArchiveConversationUseCase`, stamping or clearing `archivedAt`) publish `conversation.updated` to every
  connection, the requester included; neither is activity, so `updatedAt` and the place in the list stay. An
  archived conversation still opens and takes messages.
- Every command carrying a `conversationId` for an unknown conversation answers an `error` event before reaching a use case.
- `message.send` returns immediately while the turn streams: `SendConversationMessageUseCase` never rejects,
  records the `user_message` and runs the turn as the CEO only when the conversation is configured. A message sent
  while a turn runs joins it in the orchestrator: its `user_message` shows how it reached the CEO (`delivery`) and it
  gets no `agent_response` of its own. When the conversation is not configured the message is recorded nowhere: a `notice`
  warning with the fixed id `not-configured` (`NOT_CONFIGURED_NOTICE_ID`, one entry however many messages) is published, and the web hides it once the
  conversation is configured. The web holds a first message back until `profiles` says `configured`, so it does not reach this refusal.
  `upload.start` accepts any conversation id, so a conversation that has no messages yet (the home screen's draft) can receive uploads.
- Turn callbacks become entries with stable ids (`thought:<turnId>:<role>:<id>`, `tool:<turnId>:<role>:<toolCallId>`,
  `delegation:<delegationId>:<phase>`, `delegation:<delegationId>:steered:<uuid>` for each new instruction) so the store and the client upsert by id. `ConversationEntryService` builds
  every entry and owns the clock and the random ids.
- The conversation state (`running`, `queued`, `idle`) belongs to the conversation, not to a turn, and is
  published only when it changes. `WebConversationEventsService` places each entry in the history, then broadcasts it
  with its position, and keeps the CEO's response being written as an in-memory draft (`conversation.draft`), never
  stored.
- `SqliteConversationStoreAdapter` keeps the summaries in the `conversation` table and the entries in
  `conversation_entry` of the server database, each entry stored whole as JSON beside its id, type, time and position.
  Every call writes its change before it resolves, so `flush`, called at the end of every turn, has nothing left to
  write. `upsertEntry` is one statement: a new entry takes the next position of its conversation, a stored one keeps
  its own, and an unknown conversation is rejected. An entry whose payload does not match the protocol schema is left out of
  the history and logged.

- `LegacyConversationEntryUpgraderService` (injected with `IAgentRegistryPort`, used by the `web-histories` legacy
  importer of the database skill) turns each raw entry of a history file written by an earlier version into a
  `ConversationEntry`, so one invalid entry never costs a conversation its history. An entry that is valid passes
  through. Otherwise: an `id` missing takes the fallback the importer gives (`legacy-<place in the file>`) and a time
  missing or unreadable the time of the entry before (the creation of the conversation for the first); an
  `agent_response` with status `steered` becomes an `info` notice "The CEO took a message into the work in progress."
  with its `id` and `at`, or a `completed` response when it has text; `thought` and `tool` without `role` get `CEO`;
  `delegation` without `delegationId` gets `legacy-<entry id>` and without `summary` an empty one; `question` without
  `closed` is closed, and without `askerRole` takes the role whose display name (or identifier) is `askerRoleName`
  in `IAgentRegistryPort`, else `CEO`. An entry still invalid (unknown type, broken data) becomes a `warning` notice
  that names the original type and quotes up to 200 characters of its `text`, `response`, `title` or `message`.
  Nothing is dropped. A change to the entry schema that adds a required field adds its rule here.

- The history is read in pages. Every entry keeps its position in the history for good (`upsertEntry` replaces in
  place or appends, and returns the position). `conversation.history` (`GetConversationHistoryUseCase`) answers the
  latest page with `start`, the position of its first entry; `conversation.entries { conversationId, before }`
  (`ListEarlierConversationEntriesUseCase`) answers the page right before `before`, with its own `start`.
- `history-page.util.ts` cuts the pages. A segment starts at the beginning of the history and at each user message no
  delegation spans: a delegation spans from its `started` entry to the entry that ends it, or, while it still runs
  (`WebConversationEventsService.liveDelegationsOf`, cleared when the conversation goes `idle`), to the end of the
  history; one a restart stopped spans nothing. A page holds whole segments, as many as fit `HISTORY_PAGE_SIZE`
  (200) entries and at least one, so it always carries whole delegations with their steps and the latest page every
  delegation the squad still shows. The latest page also reaches back to the oldest question still open.

Read [references/turns-and-entries.md](references/turns-and-entries.md) before changing `message.send`,
`turn.cancel`, message attachments, the callback-to-entry mapping, entry ids, the conversation state or the draft.

## Command areas

Each area has a reference with the exact commands, events, limits and edge cases. Read it before changing that area.

The language of the interface is a choice of each device and is never part of a command or an event. The `error`, `reason`, `message` and `summary` strings of results and events are English prose that also carry an optional `code` and `params` (`codedFieldsShape` in `packages/protocol/src/message-text.ts`); the web app translates the code and shows the English text when it is absent or unknown (see the [i18n](../i18n/SKILL.md) skill).

- **Retries of a failed turn**: `retry` entries (one card per failure, `closed: true` once its wait ends), the `retry.now` and `retry.stop` commands, and a `message.send` while a retry waits, which retries now with the message instead of starting a turn. Read [references/retries.md](references/retries.md).
- **Questions**: `question.answer` with an option or a text (with attachments), the server closing questions
  (`closed: true`), and restoring questions and interrupted work after a restart (`work.resume`,
  `conversation.interrupted`). Read [references/questions.md](references/questions.md).
- **Projects and previews**: `WebProjectsService`, which broadcasts `projects.list` whenever `IProjectFoldersChangeNotifierPort` of the workspace module tells that the project folders changed (the `projects` skill); and `preview.open` (the server starts the opened preview, a web service, with what it needs when it is stopped), `preview.retry`, `preview.rebuild`, `preview.targets` (answered on request and broadcast whenever a task folder is created or released, from `ITaskFoldersChangeNotifierPort`), `preview.choose` and `preview.choices` (the preview the person chose per project of a conversation; the `preview.choices` event answers the request and is broadcast whenever a choice changes), `preview.ticket` (`{ requestId, project, task?, service, host }`, answered with a `preview.ticket` event, or a `preview.refused` event, that echoes the `requestId`, the proxy answering only that hostname and choosing its cookie from the request), `project.preview.get` and `project.preview.save` (`WebProjectPreviewService`, answered to the requester alone with `project.preview { commands, revision }` and `project.preview.result { result: saved | invalid | conflict | refused }`, over `ReadProjectPreviewUseCase` and `EditPreviewCommandsUseCase` of the `projects` skill, whose `ProjectPreviewWrite` maps one to one onto the result; `project.preview.save` is logged by type), `project.variables.get`, `project.variables.keys` and `project.variables.save` (`WebProjectVariablesService`, over the four variables use cases of the `projects` skill: `get` answers the requester alone with `project.variables { services, revision }`, the one place values reach a browser besides a `conflict`; `keys` answers `project.variables.keyList { services, missing }` with each key and `hasValue` and no value; `save { revision, services }` answers `project.variables.result { result: saved | invalid | conflict | refused }`, mapped from `SaveProjectVariablesUseCase`, whose `saved` carries only the revision, and which receives `commandBytes`, the UTF-8 bytes of the `JSON.stringify` of the command as sent, so that one over 192 KiB answers `invalid` with the `saveTooLarge` issue; a get or keys that is refused answers `project.variables.result` with the reason and its `code`; `project.variables.save` is logged by type, so a value never reaches the logger), a broadcast of `project.variables.changed { project, missing }` to every connection whenever the stored variables of a project change (`IProjectVariablesPort.onChange`) or its preview is recorded again, which changes the visible services (`IProjectPreviewPort.onChange`; it carries no value, only whether a visible key has none, so open forms reload unless edited and the panel's attention marker updates), `PROTOCOL_VERSION` raised for these commands and events (the rule is in the `remote-access` skill), `preview.output.watch` and `preview.output.unwatch` (the readings of a setup step's or a service phase's output, per connection, `WebPreviewOutputService`, closed with the connection), `preview.changed`, `preview.focus` and `preview.reload` broadcasts, which run the setup steps and the services (a dev web service behind an authenticated reverse proxy) or the build of a web service of a project or of one of its task folders (the `preview` skill).
- **Board**: the `artifacts.*`/`artifact.*` commands over `IArtifactsPort` acting as the web user, the
  `artifact.result` answers, the `artifact.updated`/`artifact.deleted` broadcasts and `projects.list`. Read
  [references/board.md](references/board.md).
- **Skills**: `skills.list`, `skill.get` and `skill.delete` over `IAgentSkillsPort`; the web never writes a skill.
  Read [references/skills.md](references/skills.md).
- **Agents**: the stateless configuration API (`agents.list`, `models.list`, `efforts.list`, `profiles.get`,
  `profiles.set`, `squads.list`, `squads.save`, `squads.delete`, `squads.apply`), the cached `quota.get` and `auth.status` queries that answer `quota.failed`/`auth.status.failed`
  (never `error`), the CLI login (`auth.login`, `auth.input`, `auth.cancel`) broadcast to every connection, and the
  agent detection (`WebAgentAvailabilityService`, over `ListAgentAvailabilityUseCase`): `agents.availability { refresh? }`
  answers the requester with `agents.availability { agents }` (`agentId`, `displayName`, `installed`, `instructionsUrl`;
  the CLI's path stays on the server), and `refresh` reads the `PATH` and broadcasts `auth.status` again.
  The first run checks the machine (`WebRequirementsService`, answering the requester only): `requirements.get {
  refresh? }` answers `requirements { git, node, pnpm, installable }`, each check `{ ok, version?, hint?, code?, params? }`
  (`CheckRequirementsUseCase`; `installable` lists `xcode-clt` on macOS while git is missing), and `requirements.install {
  name: 'xcode-clt' }` runs `xcode-select --install` (`InstallRequirementUseCase`, on the platforms that have an
  installer) and answers `requirements.install` `started` or `failed` with `error`. The service passes
  `onServerMachine` (neither `viaRemote` nor `fromNetwork`) to both use cases, which offer and start no installer for
  a page on another device (`requirement.notOnThisMachine`). `requirements.install` is logged by type.
  Read [references/agents.md](references/agents.md).
- **Speech setup** (`WebSpeechService`, read the `speech-to-text` skill): `speech.install { model? }` saves
  `STT_MODEL` when another offered model is named and runs the setup (an unknown model answers `error`), `speech.cancel` stops it
  and `speech.remove` deletes what it downloaded; every connection follows through `speech.status`. The three are logged
  by type.
- **Pending questions**: `questions.pending` answers the requester with `questions.pending { questions }`, every open
  question of every conversation (`ListPendingQuestionsUseCase` over `WebConversationEventsService.pendingQuestions()`
  and the conversation titles), the oldest first. The hosts home of the web app gathers them across hosts.
- **Settings**: `settings.get`, `settings.set`, `settings.reset` over the runtime settings and the user language,
  the `remote.link.get` and `lan.access.get` queries, the `settings` broadcast after a change, the `settings.result` of each change for its requester, and `settings.discord.test`. Secrets travel only as
  `{ set }`. Read [references/settings.md](references/settings.md).
- **Push**: `push.key`, `push.subscribe` and `push.unsubscribe` through `WebPushService`, answered with `push.key` and `push.result`; `subscribe` is logged by type only (the subscription holds the device's keys). Read the [push-notifications](../push-notifications/SKILL.md) skill.
- **Composer**: `prompts.history`, the per-connection `files.search` session for `@` mentions and the framed
  `upload.*` protocol into `.arc-uploads/<conversationId>/`. Read [references/composer-commands.md](references/composer-commands.md).

## Health

`GET /health` belongs to `AppController`.

## Serving the web app

`WebStaticModule` (imported by `WebModule`) configures `ServeStaticModule` from `WEB_STATIC_DIR`: when it
is set, the server serves that directory (the build of `packages/web`) on `PORT` and answers every other
`GET` with its `index.html`, so the client-side routes of React Router resolve. The page and `/ws` then share
one origin. When it is empty nothing is served. `SERVER_ROUTES` in `web-static.module.ts` lists the paths the
server answers itself (`/health`, `/ws`); a new HTTP route of the server is added there, or the fallback
shadows it. The Docker image sets `WEB_STATIC_DIR`.

Without it, the web app is a separate app (Rsbuild dev server or preview locally, any static host otherwise)
that reaches the server through the WebSocket, so its origin must be listed in `WEB_ALLOWED_ORIGINS` unless
a proxy in front of both makes the upgrade same-origin.

## Environment

`WEB_ENABLED` (default `true`; `false` leaves `WebModule` out of `AppModule`, remote access included), `WEB_ACCESS_TOKEN`,
`WEB_ALLOWED_ORIGINS` (live, refused when it would leave out the origin of the page that changes it), `WEB_STATIC_DIR`, and `REMOTE_ENABLED` and `REMOTE_URL` of the remote module that `WebModule` imports. The agent login commands follow `AGENT_AUTH_LOGIN_TIMEOUT_MS` and `AGENT_AUTH_STATUS_TIMEOUT_MS`.
