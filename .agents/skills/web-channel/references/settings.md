# Settings commands

`WebSettingsService` serves the settings page over `GetSettingsUseCase`, `ChangeSettingsUseCase` (settings module),
`TestDiscordConnectionUseCase` (Discord module, which `WebModule` imports) and `IAgentConfigurationPort` for the user
language.

- `settings.get` answers the requester with `settings { settings, restart }`: the user language first (`USER_LANGUAGE`, group
  `general`, kind `text`, source `saved` or `default`, default `English`; it lives with the preferences and has no
  environment variable, `envOnly: false`), then every catalog setting with `kind`, `group`, `apply`, `source` (`app` for a
  setting the app that runs the server manages), `env`,
  `envOnly`, `value` and `defaultValue` (`options` for a `choice`). A secret carries only `value: { set }` and no default, never its value.
  `restart { pending, available }` lists the restart settings changed since the server started
  (`RuntimeSettingsService.pendingRestart()`) and whether `IServerRestartPort.canRestart()`.
- `remote.link.get` answers the requester with `remote.link { link }` (`WebRemoteLinkService`, over `RemoteLinkService.current()`
  of the remote module): the link remote access runs under, or `null` while it is off (disabled, `REMOTE_URL` missing or
  untrusted, or an access token under 32 characters). Whenever that link changes, `WebRemoteLinkService` broadcasts
  `remote.link` to every authenticated connection, so a client asks once and then only listens.
- `lan.access.get` answers the requester alone with `lan.access { access }` (`GetLanAccessUseCase` of the way-in
  module, the `host-supervisor` skill): `network { links }` (one link per LAN address of the machine, each carrying the
  token; empty without one), `loopback` while the server listens on loopback only, or `withheld` for a connection that
  is not on the server's machine (`isOnServerMachine` of `utils/server-machine.util.ts`: neither `viaRemote` nor
  `fromNetwork`, the rule `WebRequirementsService` follows too). It is never broadcast and never logged.
- `settings.set { requestId, changes }` takes the values by key, `USER_LANGUAGE` included. The language is checked with
  `userLanguageSchema` and every other value by `ChangeSettingsUseCase` against the catalog before anything is saved;
  then the settings are saved and the language stored (`setLanguage`). `settings.reset { requestId, keys }` removes the saved
  values (`resetLanguage` for `USER_LANGUAGE`).
- A change or a reset of an `envOnly` setting is refused (`X can only be set with its environment variable`), and so is
  one of a setting whose source is `app` (`X is set by the app that runs the server`). Each change answers its requester alone with `settings.result { requestId }`:
  `ok: false` with `error` when refused (`Unknown setting: X`, `X: <schema message>`, or a lock-out refusal of
  `ChangeSettingsUseCase`, which gets the connection's `crossOrigin`, `fromNetwork` — a WebSocket peer that is not
  loopback — and `viaRemote` — a data channel of remote access — and the port the server listens on), or `ok: true` once saved, after
  the `settings` broadcast to every connection, the requester included, so the requester holds the new values when it
  learns the save went through.
- `settings.discord.test { token?, guildId? }` answers the requester with `settings.discord.test.result`
  (`ok: true` with `botName` and `guildName?`, or `ok: false` with `error`). A blank `token` tests the saved one; an
  absent `guildId` tests the saved server and an empty one tests none.
- `server.restart { requestId }` calls `IServerRestartPort.restart()` (host-supervisor module) when it can and answers
  nothing, since the connection drops; otherwise it answers `settings.result { ok: false, error }`.
- The three changing commands are logged by type only: `settings.set` and the test carry the bot token.
