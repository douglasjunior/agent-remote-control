# Settings hub

Every configuration screen is a section of one hub at `/settings`: General, Agents, Squads, Skills, Network, Discord
and Advanced, in that order. The pieces live in `components/settings-hub/`; the squad and skill components they render
stay in `components/squads/` and `components/skills/`, the server settings fields in `components/server-settings/`,
the agent logins in `components/auth/`, and `components/settings/` holds the agent pickers of the conversation
settings sheet and the squad editor, which are another thing.

## Routes

| Route | Renders |
| --- | --- |
| `/settings` | the section list on a phone; on a wide screen it redirects to `/settings/general` |
| `/settings/general`, `/agents`, `/discord`, `/advanced` | `ServerSettingsSection` |
| `/settings/squads`, `/squads/new`, `/squads/:squadId` | `SquadsSection` |
| `/settings/skills`, `/skills/:skillName` | `SkillsSection` |

- The nested detail routes are children without an element of the section route, so one `SquadsSection` or
  `SkillsSection` stays mounted while the detail changes; the section reads `useParams` and `useMatch`.
- `MovedToHub` redirects the old addresses, keeping the rest of the path, the search and the router state: `/skills`,
  `/skills/:name`, `/squads`, `/squads/new` and `/squads/:id` go to the same path under `/settings`. A `/settings?tab=x`
  address goes to `/settings/x` (an unknown `x` to General), on a phone too.
- `settings-paths.ts` holds every path helper (`settingsPath`, `squadsPath`, `skillsPath`, `NEW_SQUAD_PATH`) and
  `settingsState`. `settings-sections.ts` holds `SETTINGS_SECTIONS` (id, label, one-line description, icon),
  `sectionOf` and `HUB_WIDE_QUERY`.

## Layout and navigation

- `SettingsHubLayout` is the layout route: a header (the h2 "Settings" and the X "Close settings"), `SettingsNav`, the
  section as an `<Outlet>` and, below, `SettingsSaveBar`. The X returns to `returnTo` of the router state, or to `/` for
  a hub opened from its address.
- The header gear (`/settings`) and every link into the hub carry `returnTo` in the router state; `settingsState` gives
  the state of a link: from outside the hub it is the page the link sits on (path and search), inside it keeps the
  `returnTo` it has. The conversation settings sheet ("Manage squads", "Save as squad") and the skill links of the feed use it too.
- From `HUB_WIDE_QUERY` (1024 px of viewport; `useMediaQuery` decides, so a spec makes the hub wide with
  `stubWideHub` from `test/wide-hub.ts`) the nav is a 14 rem column at the left of the section. Below it the hub shows
  one thing at a time: `/settings` is the list alone, each row with its icon, label, description and a chevron; a
  section opens full screen under a "Back" link to `/settings`; a detail route (a skill, a squad) has no hub Back, only
  the "Back" of its detail, which goes to its section list.
- The section sits in a `@container/hub` and every section starts with `SettingsSectionHeader` (h3 title, one line,
  optional primary action: "New squad", "New skill").
- Squads and Skills lay out through the hub container: from `@3xl/hub` (48 rem of content) the list and the detail are
  side by side (the detail pane shows "Pick a squad" or "Pick a skill" while none is open); below, the route shows one of
  them and the detail's "Back" (`@3xl/hub:hidden`) returns to the list. The detail pane is a container of its own for
  the layout of its content.
- `SettingsNav` marks the active section (`aria-current`), and a section holding an unsaved draft shows a dot
  (`bg-attention`), one holding an invalid draft a destructive dot, each with a screen-reader suffix in the link name
  ("Discord (has unsaved changes)", "(has an invalid value)").

## Server settings sections

`ServerSettingsProvider` (in the layout) reads the settings through `useSettingViews` (components/server-settings: `SettingsViewsProvider`, mounted once in
`AppLayout`, sends `settings.get` on every `open` and keeps the `settings` it receives; anything else reads that same copy,
with `useSettingView(key)`), saves through `useSaveSettings`, and keeps the drafts and the Discord test above the sections,
so a draft survives switching sections.
`useServerSettings` reads it; `ServerSettingsSection` shows the groups of its section.

- `sectionOf` places each setting: `KEY_SECTIONS` (`USER_LANGUAGE`, `PUSH_ENABLED`, `WORKSPACE_DIR`), then
  `GROUP_SECTIONS` (`discord`, `agents`, `network` and `remote` in Network, `speech` in Speech), and
  anything else, including a group a newer server adds, goes to `advanced`.
  - **General**: `UiLanguageField` (the language of the interface on this device, with the offer to set the agents' language to match), then `PushNotificationsControl` (the "Notify me on this device" button, with the note for an unsupported browser, a blocked permission or a host with push off; left out where the host shows notifications itself, `nativeNotifications`), then `MachineToolsSection` (the Git, Node.js and pnpm check of the first run, see [agent-logins.md](agent-logins.md)), then the agents' language (`USER_LANGUAGE`, labeled "Agent language"), `PUSH_ENABLED` (labeled "Notifications": it governs push and the desktop app's native notifications alike) and the projects folder.
  - **Agents**: `AgentAvailability`, one row per agent with its install state and, once installed, its sign-in (see
    [agent-logins.md](agent-logins.md)), above the "Agent login" group with its two timeouts.
  - **Discord**: the bot, its token and server, and "Test connection".
  - **Network**: the "Server" group (port, listen address, web interface, access token, allowed origins), with
    `LanAccessPanel` right below the listen address (`HOST`), and remote
    access: `RemoteAccessForm` in place of the `REMOTE_ENABLED` and `REMOTE_URL` fields (its changes save at once and never become drafts; both locked, with a note, when the environment sets them, and on a page whose `transport` is `webrtc` or `turn`, with a note that remote access cannot be turned off or moved to another server through itself), then `RemotePairing`: the "Show QR code" and "Copy link" buttons that pair a phone, from the link the host sends.
  - **Speech**: `SpeechSettingsPanel` (the state of speech recognition on the host with the device it runs on, Install,
    Remove, Cancel and the model select, from `speech.status`; `STT_MODEL` is not shown as a
    field), then the other `speech` settings, `STT_DEVICE` among them.
  - **Advanced**: attachments, session idle timeout, question timeout and log retention (the "Sessions and logs"
    group), shell commands, turn retry delays and delegation limits, and the read-only "Set at start"
    group (`system`).
- One centered column (`max-w-3xl`), one `section` per group in the order its first setting arrives, titled from
  `groupTitle` (`GROUP_TITLES`; the `general` group reads "Sessions and logs" in Advanced); a group or a key the app does
  not know shows by its name, so a newer server still renders. A closing line says a saved value takes the place of its
  environment variable. The loading status shows inside each section until the first `settings`.
- The rows of Settings are fields saved together, except remote access: `RemoteAccessForm` saves a switch and a radio choice at once, the same in Settings, the share dialog and the wizard. No text the user reads names an environment variable; the monospace key caption of a row, and the note of a form the environment locks, are the exceptions.
- Each `SettingField` is a `group` named by its label (`SETTING_TEXTS`): the label, a source badge (`Saved`,
  `Environment`, `Default`, `App`), `Unsaved` while changed, the variable name in mono (none for the language), the
  description, and for an `apply: 'restart'` setting "Applies when the server restarts.". The control sits beside the
  text from `sm` and below it on a phone.
- A setting with `envOnly`, or whose source is `app` (the app that runs the server manages it), shows its value read-only
  (`Enabled`/`Disabled`, the text or `Not set`) in an `output`, with its source badge, no input and no reset. A
  `CircleHelp` button ("Where this value is set", reachable by keyboard) beside the label opens the tooltip "This value
  can only be set with the environment variable <NAME>." (`view.env`, the key when absent), or for source `app` "The ARC
  app that runs this server sets this value…". In the desktop app a setting of source `app` that the app changes itself
  (`DESKTOP_CHANGEABLE_SETTINGS`, offered by the host's `settingChange(key)`: the projects folder) has a "Change…"
  button beside the value that calls the bridge's `changeSetting(key)`; the app runs its own flow (folder dialog, check,
  restart) and nothing is drafted or sent from the page.
- `LanAccessPanel` renders only where `useHost().onServerMachine` (the desktop app, a browser on a loopback address),
  so no other page asks; `useLanAccess` sends `lan.access.get` at each mount and each `open` and keeps the last
  `lan.access`. For `network` it says devices on the same network open ARC with the link (or one of the links, one per
  network) already signed in and that the link carries the token, so keep it private, then one row per link named by
  its address and port (`aria-label`; the token shows nowhere): `QrCodeLink` ("Show QR code"/"Hide QR code"
  and "Copy link", shared with `RemotePairing`); with no link, that the computer has no network address. With `HOST` in
  `restart.pending` (passed as `pending`), `network` adds that after the restart the server listens on this computer
  only, and `loopback` says devices of the network can open ARC after the restart; `loopback` without it and
  `withheld` show nothing. It follows the address in effect, never a draft or a saved value alone.
- Controls by kind: `Switch` (boolean), `Input` with `inputMode="numeric"` and a unit hint (days, characters) for an
  integer, `Input` for text, `ChoiceSelect` for a choice.
- A duration (an integer whose key ends in `_MS`) is edited in `minutes`, or in `seconds` when its default is under a
  minute (`timeUnitOf` in `setting-units.ts`, the only place that chooses: `AGENT_AUTH_STATUS_TIMEOUT_MS` and
  `TURN_RETRY_BASE_DELAY_MS` are seconds, every other `*_MS` is minutes). The `Input` has `inputMode="decimal"`, the unit
  beside it and takes decimals (`1.5`); a draft is that text, converted to whole milliseconds by `checkDraft`, and a
  field shows `toUnitText` of the value in use (up to six decimals, so a millisecond round-trips). A hint under the
  field says `off` for 0 and the minutes and seconds (`1m 30s`, `2h`) when the unit alone does not. A draft that stands
  for the same milliseconds is not a change (`5.0` for `5`). Messages speak in the unit ("Use a number of minutes, such
  as 1.5", "That is more minutes than can be saved"); the schema's "Use a number above 0" and "Use 0 or more" stay
  as they are. A read-only duration reads `1 minute`, `1.5 minutes`, `15 seconds`, `0 minutes · off`. Storage, the
  protocol and the environment variables stay in milliseconds.
- A secret is write-only: `Set` or `Not set`, then "Set"/"Replace" opens a password field ("Cancel" closes it) and
  "Clear" saves it empty ("Cleared when you save", "Undo"). The saved value never reaches the browser.
- "Remove saved value" shows only on a saved value and sends `settings.reset` at once; the value of the environment
  variable, or the default, applies again.

### Changing and saving

- Changes are drafts by key until "Save changes", in `SettingsSaveBar` below the hub, whichever section is open, while
  any draft differs ("N unsaved changes", "Discard"). `checkDraft` checks each one as it is typed with `SETTING_SCHEMAS`
  (`userLanguageSchema` for the language), the schemas the server checks with, and shows the message under the field; an
  invalid draft disables saving. An integer must be digits, a duration a plain number (no sign, comma or exponent).
- Saving sends one `settings.set` with every changed value and a new `requestId`, and waits ("Saving…", fields
  disabled) for the `settings.result` of that `requestId`: `ok: true` drops the saved drafts, toasts "Settings saved"; `ok:
  false` shows its `error` in the bar and keeps the drafts. A connection that leaves `open`
  before the answer ends the wait with "The connection closed before the server confirmed the change. Check the values
  and try again.", keeping the drafts. `settings.reset` waits the same way. Every `settings` broadcast refreshes the
  values, keeping the drafts.
- While `restart.pending` of the last `settings` holds keys, a notice above the section reads "Restart the server to
  apply <labels>.", with a "Restart now" button when `restart.available`. It sends `server.restart { requestId }` and
  shows "Restarting…" until the connection opens again; a `settings.result` refusal for that `requestId` shows its
  `error` in the save bar.
- The Discord group ends with "Test connection": it sends `settings.discord.test` with the token typed in the form
  (none, to test the saved one) and the server ID of the form, and shows "Connected as <bot> in <server>." or the
  error inline ("Testing…" meanwhile). Nothing is saved.

## Squads section

A squad is a saved set of role profiles (agent, model, effort) applied to a conversation in one go. `SquadsSection`
sends `squads.list` on every `open` (and `agents.list` while no agents are known) and keeps the list of the last `squads`.
Its header has "New squad" (`/settings/squads/new`).

- `SquadList`: the squads by name, each a `NavLink` with the name, a `Default` badge for the default squad, the description
  clamped to two lines and the roles it sets (`SkillRoles` labelled "Sets"). Without squads it says how to start.
- `SquadEditor`: Name, Description, the "Default for new conversations" switch (the server keeps one default and applies
  it to a conversation that starts without settings) and one row per role. The roles are those of a conversation the
  server described in a `profiles`, else `TEAM_ROLES`, plus any role the squad already sets (`squadRoles`).
- A role is in the squad or not: "Add" shows its `RoleEditor`, "Leave out" removes it ("Not in this squad: a
  conversation keeps its own setup for this role."). Applying the squad leaves the roles it does not set as they are.
- Saving ("Create squad", "Save squad") needs a name, at least one role and every role complete (`completeChoice`); it
  sends `squads.save` with the ids only and waits ("Saving…"). The next `squads` toasts "<name> saved" and opens a new
  squad found by its name; an `error` without `conversationId` shows inline in the editor it came from.
- The section holds one `useAgentOptions`, so the lists of models and efforts survive between squads.
- Delete (a trash `IconButton`) is confirmed in an `AlertDialog`; it sends `squads.delete` and the next `squads` toasts
  "<name> deleted" and returns to the list, or an `error` is toasted. Conversations that applied it keep their profiles.
- `/settings/squads/new` reached through "Save as squad" starts from the conversation's profiles, carried as `draft`
  in the router state.

### RoleEditor and RoleForm

`components/settings/role-editor.tsx` is controlled: `value` (a `ProfileDraft`) and `onChange`, the three cascading
`OptionSelect`s (an agent clears model and effort, a model clears effort), asking for the lists of what is picked. It
sends nothing. `completeChoice` (`profile-choice.ts`) gives the `ProfileChoice` once it runs: a model when the agent
offers models, an effort when the model offers efforts. `RoleForm` wraps it for the settings sheet with Cancel and
Save; the squad editor uses `RoleEditor` per role.

### In the conversation settings sheet

- A "Squad" section at the top says where the roles come from ("Now: Squad <name>", "Squad <name> · customized" or
  "Custom", from `appliedSquad` and `customized` of the last `profiles`), with "Manage squads" (`/settings/squads`).
- "Apply squad" (asks `squads.list` whenever the sheet opens) sends `squads.apply` on pick; the roles update from the
  `profiles` broadcast, which toasts "Squad <name> applied". An `error` for the conversation shows in the section while
  no role editor is open.
- "Save as squad" opens `/settings/squads/new` with the roles that have an agent.
- After applying a squad any role can still be changed, and the state turns customized.

## Skills section

`SkillsSection` sends `skills.list` on every `open` and `skill.get` for the skill in the route, keeping each
`skill.detail` it receives (`null` for an unknown name). Its header has "New skill", which calls
`startConversation(CREATE_SKILL_PROMPT)`, opening a conversation with `Create a skill that ` in its composer for the
user to finish.

- `SkillList` filters by text (name or description) and by role (`ChoiceSelect` over the roles some skill is listed for), and
  groups the skills in "Custom" (the user's, first) and "Built-in". Each row is a `NavLink` with the name, the
  description clamped to two lines and `SkillRoles` (the agent color dot and label of each role).
- `SkillDetail` shows the name, a Custom or Built-in badge, the description, the roles with their `AgentMark` and the
  content as Markdown. A built-in skill is read-only. A custom one offers "Ask the CEO", which calls
  `startConversation(changeSkillPrompt(name))`: the conversation opens with `Change the skill "<name>": ` in its
  composer for the user to finish.
- A custom skill also has Delete (a trash `IconButton` at the right of its name), confirmed in an `AlertDialog`: it sends
  `skill.delete`, and the matching `skill.result` returns to the list with a toast (or shows the error in a toast).
- Any `skill.deleted` makes the section ask for the list again, and for the open skill when it is the deleted one, since a
  built-in skill it replaced comes back.
- `startConversation(prompt)` (in `ConversationsProvider`) keeps the prompt by request id and navigates with it in the
  router state; `ConversationPage` reads it once, hands it to `ConversationView` as `initialPrompt` (the composer's first
  text) and replaces the history entry without it, so a reload does not seed the composer again.
- The skill links of the feed (`ActivityGroup`) open `/settings/skills/:name`, and closing the hub returns to the conversation.
