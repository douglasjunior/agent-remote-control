---
name: web-app
description: >
  React web app in packages/web-app (shared) and packages/web (browser entry): folder layout, the IServerConnection interface and its WebSocket and
  WebRTC implementations, the p2p build, the connection badge, access token handling, conversation state, the feed and composer, the mission
  board, the squad panel, usage and agent login indicators, the home screen, the settings hub (general, agents, squads, skills, network, Discord, speech and advanced sections), the import convention,
  testing with Testing Library and fake connections, vendored shadcn/ui components, and the translated interface (see the i18n skill). Use when
  working with the web package, React components, the browser connection to the server or the
  access token form.
---

# Web app

> **Maintaining this skill**
>
> Update this document whenever any rule described here changes. The criterion is not
> *which* rule — it is the nature of the change: a layout, connection, import or testing rule
> changed → update; a visual tweak that preserves the described behavior → leave it alone.

The interface is a React + React Router + Tailwind v4 + shadcn/ui app in two packages. `packages/web-app`
(`@agent-remote-control/web-app`) holds everything both entries render: components, connection, conversations, pages,
router, theme, push, lib, ui, the styles (`index.css`) and the test helpers. It exports its files by subpath
(`"./*": "./src/*"`, no barrel): an entry imports `@agent-remote-control/web-app/connection/connection-context.js`. It
has no build of its own; each entry compiles it, so an entry's Rsbuild config lists the package in `source.include` and
sets `resolve.conditionNames: ['source', '...']` for the protocol's sources. `packages/web`
(`@agent-remote-control/web`) is the browser entry: `main.tsx`, `index.html`, `public/`, the Rsbuild config and the `p2p`
build. The desktop renderer (`packages/desktop/src/renderer/`) is the second entry. The app talks to the server only
through `@agent-remote-control/protocol`, over a WebSocket or WebRTC.

## Layout

```text
packages/web/
├── index.html, public/      # the page, the manifest, icons, the push worker and the preview origin scripts
├── rsbuild.config.ts        # the `server` and `p2p` builds, the dev proxy
└── src/main.tsx             # bootstrap: HostProvider + ConnectionProvider + RouterProvider over `createBrowserApp` or `createHostedApp`

packages/web-app/src/
├── index.css                # Tailwind and the theme variables, imported by each entry
├── router.tsx               # route table (`routes`)
├── i18n/                    # the i18next instance, language detection and choice, the bundled locale resources, the push worker's copy of the language
├── locales/                 # `<language>/<namespace>.json`: en, pt and es, one namespace per area of the app
├── host/                    # AppHost (what the page can do where it runs), HostProvider/useHost, the browser, hosted and desktop factories, useHostNavigation
├── connection/              # IServerConnection, ChannelServerConnection and its WebSocket and WebRTC transports, remote link, the known hosts of the p2p home, AccessTokenStore, context
├── conversations/           # reducer, context, entry grouping, open question, team state, presence, conversation paths
├── artifacts/               # the mission board of each conversation: reducer, context, useBoard, tree helpers, labels, paths
├── push/                    # push notifications of this device: the worker scope and registration, the subscription to the host's key, usePushNotifications
├── theme/                   # ThemeProvider and useTheme (light, dark, system)
├── pages/                   # route-level screens and HostsHomePage, the home of the p2p build
├── test/                    # FakeServerConnection, renderApp, feed providers, fixtures
├── components/              # app components; components/ui is vendored shadcn
│   ├── agent/               # AgentMark: the round lens with an animated glyph per role
│   ├── squad/               # SquadPanel (right panel), Station, spine and motion hooks, squad status
│   ├── usage/               # UsageIndicator (header), UsagePanel, useAgentQuota, quota levels
│   ├── push/                # PushNotificationsControl, the "Notify me on this device" button of the General section
│   ├── auth/                # AgentAuthProvider (state and toasts), AgentLogins (Agents section), AgentLoginCard, useAgentAuthStatus
│   ├── artifacts/           # ArtifactBoard (list and kanban), ArtifactPane and ArtifactDetail, create dialog, properties, ProjectsSelect (the multi-select of projects), activity
│   ├── skills/              # SkillList, SkillDetail, SkillRoles and the skill prompts
│   ├── hosts/               # the hosts home: HostCard, NeedsYouInbox, host state, useHostConnections
│   ├── preview/             # PreviewPanel (authenticated proxy iframe over WebSocket, or tunnel over direct WebRTC), usePreview, the preview commands dialog and the variables dialog (PreviewVariablesDialog, its editor and hooks usePreviewVariables and useVariablesMissing)
│   ├── home/                # the home screen parts: RecentConversations, SquadPicker, the squad choice, the focus request paths
│   ├── squads/              # SquadList, SquadEditor, useSquads and the roles a squad can set
│   ├── settings/            # RoleEditor (agent, model and effort), RoleForm and the option lists, shared by the settings sheet and the squad editor
│   ├── settings-hub/        # the hub: layout, section nav, server settings provider and sections, squads and skills sections, the path helpers, the old-address redirect
│   ├── requirements/      # `MachineRequirements` with `useRequirements` (Git, Node.js and pnpm of the server's machine, `requirements.get`/`requirements.install`), shown by the first run and by Settings › General (`MachineToolsSection`)
│   ├── server-settings/     # the fields of the server settings: SettingField, drafts and their checks, duration units, texts, the Discord connection test, `SettingsViewsProvider` with `useSettingViews`/`useSettingView` (the one copy per connection of `settings.get`/`settings`, mounted in `AppLayout`), `useSaveSettings` (the `settings.set`/`settings.reset` request and `settings.result` correlation every save uses), `LanAccessPanel` with `useLanAccess` (the LAN links below the listen address) and `RemoteAccessForm` (the remote access switch and server choice, shown by the wizard, the share dialog and Settings › Network)
│   ├── prompt-input/        # PromptInput and its hooks: history, file mentions, attachments, voice
│   └── entries/             # feed rows: handoff rows, activity groups, messages, questions, retries
└── lib/                     # cn(), agent-identity (mark, color, stage, responsibility per role), tool-label, formatting, clocks, media query, useStoredFlag, randomId, copyText and useCopyText
```

## App shell

- `AppLayout` renders a header (a `PanelLeftOpen`/`PanelLeftClose` `IconButton` "Show conversations"/"Hide conversations" with `aria-expanded`, the primary "New conversation" button, the truncating `h1`, then on the right the settings gear (an icon link with a tooltip to `/settings`, with a red dot while an agent needs a login), the usage indicator and the connection badge) above the page. The skills, squads and agent logins have no header control: they are sections of the settings hub. `AppLayout` also wraps the app in `AgentAuthProvider` and mounts the sonner `Toaster` once, so every toast of the app and of the specs renders, with `DesktopUpdateToast` beside it and `ShellProblemToast` (`components/shell/`), which shows the `problem` of `shell.status` as a warning that stays until closed, comes back only for another problem and goes when the problem does.
- From 768 px of viewport the conversation list is a docked `aside` (`id="conversation-list"`, 288 px until the person resizes it with its `PanelResizer`, `listPlacement` of `lib/side-panel-room.ts`, kept under `arc.conversationListWidth`) that pushes the page; the page reads the width it takes from `conversationListWidth` of `useAppOutlet`; it stays mounted and `hidden` while closed, defaults to closed and the choice is kept by `useStoredFlag` under `arc.conversationListOpen`. Below 768 px the same toggle opens `ConversationList` in a left shadcn `Sheet` (not persisted), which picking a conversation closes (`onNavigate`).
- "New conversation" lives only in the header. On `/` it focuses the composer of the home screen (it navigates to `/` with `homeFocusState()` in the router state) instead of creating a conversation.
- `AppLayout` gives its page an outlet context (`useAppOutlet`, `AppOutletContext`) with `conversationListWidth` (0 unless the list is docked and open), `showConversations`, which opens the docked list or the drawer, and `headerActions`, the element at the far end of the header that a page fills through `HeaderActions` (`components/header-actions.tsx`, a portal into it). `AppLayout` knows nothing of what a page puts there, and a page that renders no `HeaderActions` leaves it empty; the conversation page puts its preview toggle and, last, its squad toggle there, mirroring the conversation list toggle at the far left. A header narrower than `@xl` (it measures itself, since a docked list takes part of the window) drops the `h1` and shows "New conversation" as an icon only; below `sm` the connection badge is an icon too and the gaps tighten, so the gear, usage and connection controls fit from 320 px (`app-layout.spec.tsx` checks that none of them is hidden and that no Skills link, logins button or "More" menu is left).
- `useStoredFlag` (`lib/`) keeps a UI boolean in `localStorage` under an `arc.*` key, in memory when storage throws.
- Copying to the clipboard goes through `copyText(text, anchor)` (`lib/copy-text.ts`), which resolves to whether it copied; ESLint bans `navigator.clipboard` elsewhere. The page is also opened over plain HTTP at a local network address, where `navigator.clipboard` is undefined, so outside a secure context or when `writeText` rejects it selects the text in a non-readonly, 16px, off-screen textarea (`tabIndex = -1`) with `select()` and `setSelectionRange` and runs `execCommand('copy')`. The textarea goes inside the `[role="dialog"]` of the `anchor` (the clicked button) so a modal's focus trap keeps it, and the previous focus and selection are restored. Buttons use `useCopyText(text)` (`lib/use-copy-text.ts`): `copy` is the click handler and `status` is `idle`, `copied` (the button says "Copied" or shows a check) or `failed` (a `role="alert"` line tells the user to copy by hand), resetting to `idle` when `text` changes or after `COPY_STATUS_RESET_MS`. Specs set the context with `stubClipboard` (`test/clipboard.ts`).

## Connection

- Components depend on `IServerConnection` (`transport`, `connect`, `disconnect`, `send`, `onEvent`, `onStatus`, `onTransport`,
  `hasAccessToken`, `setAccessToken`), never on a transport. Status is `'starting' | 'connecting' | 'open' | 'unauthorized' | 'closed' |
  'incompatible' | 'untrusted'`; transport is `'websocket' | 'webrtc' | 'turn'`. The `on*` methods return an unsubscribe function.
  `hasAccessToken()` says whether a token is at hand (in storage or in a link the page was opened with)
  and `setAccessToken(token)` keeps the one the user typed.
- The host: each entry builds a `HostApp` (`host/app-host.ts`: the `AppHost`, the connection and the router basename)
  and renders `HostProvider` around `ConnectionProvider`; components read what the page can do with `useHost()` and
  never detect it (no `window.arcDesktop`, no transport test to tell the host apart). `AppHost` holds `kind` (`browser`, the page a server
  serves; `hosted`, the `p2p` build; `desktop`, the desktop window), `remote` (the page reaches its server over remote
  access), `onServerMachine` (the page runs on the server's computer: always in the desktop app, never in the hosted
  app, and in a browser when the page was opened on a loopback address), `nativeNotifications`, `language` (the
  `ILanguageStore` of the interface language), `serverHostname()`, `settingChange(key)`, `showsSetting(view)` (whether the settings hub lists a setting), `updates` and `requests` (the
  bridge's update offer and its navigate and share requests; `null` outside the desktop app). Specs build hosts with
  `test/test-host.ts` (`browserHost`, `hostedHost`, `desktopHost`) and `renderApp(path, { host })`.
- `createBrowserApp()` (`host/browser-host.ts`) is the relative `/ws` WebSocket; `createHostedApp()` the hosted app's
  WebRTC connection under `/i/<instance id>`, `null` without a remote link. `createDesktopApp(api)` (`host/desktop-host.ts`,
  called by the desktop entry with `window.arcDesktop`, which `src/renderer/env.d.ts` declares there only) returns the
  host, the startup capability and a `DesktopServerConnection`, which opens a WebSocket at `<address.url>/ws` with the
  token of the bridge, moves to the new address on `onAddressChange` and attempts nothing while the address is `null`,
  where its status is `starting` (not `closed`). Its `hasAccessToken()` is always true: the token comes from the app
  with every address, so a refused token (`unauthorized`) waits for the next address instead of asking the person. It
  calls `reportConnected()` at every `open`.
- Host-specific behavior reads the host: `microphone` (`IMicrophoneAccess`: the browser's permission for the page through the Permissions API, or the desktop app's system permission through the bridge, by `DesktopAppMicrophone`, which maps the bridge's answer, the system and whether its settings open, to the blocked microphone) tells the composer whether the microphone is blocked and where to allow it, `nativeNotifications` hides "Notify me on this device", `useHostNavigation`
  turns `requests.onNavigate` (a clicked notification) into router navigation, `ShareDialog` opens on `requests.onShare`,
  `DesktopUpdateToast` offers `updates` as a toast that stays until the person takes its action (restart, move to Applications, Microsoft Store; the app confirms a restart) or closes it, and comes back only for a newer version, `serverHostname()` gives previews the server's
  host, `kind` picks the wording that depends on the window (the WebSocket badge text, "Open preview in your browser",
  the computers link of the hosted app's badge), `remote` locks `RemoteAccessForm` and `onServerMachine` words the
  first-run requirements and leaves its Phone step out. `DesktopStartupGate` (wrapping the router in the desktop entry,
  given `startup`) covers the app with `DesktopStartupScreen` (logo, status, folder question, missing folder, start
  error, closing, roles and focus set) while the startup state is not `ready` and, once, until the first sign-in
  ("Connecting…"); the app stays mounted underneath, `inert`. A setting the environment or an app fixes (`envOnly` or
  source `app`) is read-only in a browser; the desktop window lists only what the person can change there
  (`showsSetting`, which also leaves out the access token), and the projects folder offers "Change…" (`settingChange`,
  the bridge's `changeSetting`).
  `test/fake-desktop-api.ts` is the bridge for specs.
- `ChannelServerConnection` holds the rules every transport shares; a subclass only opens one attempt (`openChannel`,
  given the stored token) and
  reports through `ChannelHandlers` (`onOpen`, `onMessage` with one whole JSON text, `onClose` with a reason, `onTransport`).
  It sends `auth` first and reports `open` on `auth.ok`. `auth.failed` or an `unauthorized` close clears the stored token,
  reports `unauthorized` and stops; `incompatible` and `untrusted` stop too. Other closes reconnect with exponential
  backoff from 500 ms to a 10 s cap, reset after a successful auth, and at once when the page becomes visible again.
  Commands sent while not `open` are queued and flushed after `auth.ok`. Once authenticated it sends `ping` every 5 s
  when none is pending; anything from the server answers it (`pong` is not forwarded), a frame of a message still
  arriving included (`ChannelHandlers.onProgress`), since the `pong` waits behind that message; a ping unanswered for 10 s drops the
  connection into the reconnection, since a vanished network closes no socket. Every message goes through `parseServerEvent`;
  invalid ones are dropped with `console.warn`. Reports of a replaced attempt are ignored.
- `WebSocketServerConnection` always connects to the relative `/ws` (`wss` on https); close code `4401` is `unauthorized`.
- `WebRtcServerConnection` reaches a host through the signaling server of the page and a data channel, both ways in
  frames. Each attempt generates an ECDSA certificate (`RTCPeerConnection.generateCertificate`), reads its fingerprint
  from a throwaway offer and sends `client.connect` with `sessionProof(token, instance id, fingerprint)`; the offer, made
  with that certificate, waits for `client.accepted`. `client.rejected` (the host refused the proof) is `unauthorized`.
  Attempts leave the TURN URLs out until one fails to connect (no channel 8 s after its offer, or a failed peer
  connection); from then on, for the life of the page, they take the relay.
  It refuses an answer whose certificate fingerprint is not the pinned one (`untrusted`) and a host of another
  `PROTOCOL_VERSION` (`incompatible`). It starts authentication as the channel opens and reads the selected
  candidate pair once for the transport badge and the signaling server's `client.connected` report. Signaling
  closes after that report, which waits up to 1 s for stats. Successful stats can update the badge later while
  the connection is open.
- `main.tsx` picks the host from `import.meta.env.ARC_TARGET`: the `p2p` target (`--env-mode p2p`,
  `build:p2p` into `dist-p2p`) is the hosted web app (`createHostedApp`), which reads the remote link (`readRemoteLink`: instance id from
  `/i/<instance id>`, fingerprint from the `fp` fragment parameter, kept as `arc.remote.<id>.fingerprint`, and ignored,
  from the link or from storage, unless it derives the instance id), uses the
  router basename `/i/<instance id>` and a token store per instance, and renders `RemoteLinkMissingPage` without a link.
  Without an instance in the path the `p2p` build renders `HostsHomePage` instead (see the hosts home below).
  The `server` target reaches the server that serves the page over WebSocket. `rsbuild.config.ts` defines
  `import.meta.env.ARC_TARGET` from the env mode, because `--env-mode` leaves `import.meta.env.MODE` untouched.
- `ConnectionProvider` owns the token state and the connection lifecycle: it asks the connection for the token
  (`hasAccessToken`, `setAccessToken`), connects when one exists and
  exposes `status`, `transport`, `hasToken` (read again from `hasAccessToken()` on `unauthorized`), `uploadLimits` (the last `upload.limits`, `null` until the server sends it), `speech` (the last `speech.status`, `null` until it arrives; read the `speech-to-text` skill) and
  `submitToken` through `useConnection()`. Without a token (never in the desktop app)
  `AppLayout` renders `MissingTokenPage`.
- `ConnectionBadge` shows the status with an icon of the transport (`Cable`, `ArrowLeftRight`, `Waypoints`); its
  popover, opened on hover or click, explains the transport and why an `incompatible` or `untrusted` host was refused.
- `ShareDialog` (components/share) is the top bar button "Open on another device": a dialog with the QR code and link of
  `useRemoteLink`, built on the shared `LinkQrCode` and `CopyLinkButton` (see the remote-access skill). The dialog is
  open while the address carries `?share=1` (the button and the desktop app's share request set it on the page shown,
  closing removes it, other parameters stay); a new desktop window loads `/?share=1`. On a conversation the dialog
  shares that conversation's link. While the link is
  null the subtitle reads "Turn on remote access to open ARC on your phone, from anywhere." and the dialog shows
  `RemoteAccessForm`, the switch and server choice that turn remote access on (also the first-run Phone step).
- `AccessTokenStore` (`connection/access-token-store.ts`) keeps the token in `localStorage` under its key (`arc.accessToken`,
  or `arc.accessToken.<instance id>` for a remote host) with `read`, `store`, `clear` and `load`. `load` first takes the
  `token` fragment parameter into storage; `takeFragmentParam` removes the parameter it reads with
  `history.replaceState` and keeps the others. Every storage access is wrapped in `try/catch`.
- Rsbuild proxies `/ws` and `/health` to the server in `dev` and `preview` with `changeOrigin: false` (Rsbuild defaults it to `true`), so the server's origin check sees a same-origin request; the target port is the `PORT` of the root `.env` (default `3000`). In the `p2p` env mode it proxies `/signal` to the p2p-server on port 3100 instead. nginx proxies the same path in production.

## Static files and push

`packages/web/public/` (specs of its scripts sit beside `src/main.tsx` in `packages/web`) is copied as it is into both builds: `manifest.webmanifest` and `icons/` (the web app manifest, linked from `index.html`) and `push-sw.js`, the push service worker, and `preview/`, the static pages and scripts served by the nginx image of `Dockerfile.preview` (`deploy/preview/`). Push is described in the [push-notifications](../push-notifications/SKILL.md) skill. The servers that serve the build (the server through `WEB_STATIC_DIR`, the p2p-server through `P2P_WEB_DIR`, and the Rsbuild dev and preview servers) answer `push-sw.js` with `Service-Worker-Allowed: /push/`.

## Imports and vendored UI

- Relative imports with the `.js` suffix, which Rsbuild resolves to `.ts`/`.tsx`. The `@/` alias is not used. An entry imports the app through the package subpath with the same `.js` suffix (`@agent-remote-control/web-app/router.js`).
- `components/ui/**` is shadcn code kept as vendored source (style `base-nova`, Base UI); it is excluded from
  coverage. Look for a shadcn component before writing one, install it with the shadcn CLI and restore
  relative imports after each CLI run.
- `pnpm lint` fails when `web-app` or `web` imports `packages/server` or `@agent-remote-control/server`; the contract with the server is `@agent-remote-control/protocol`.
- Never disable lint rules globally to make generated code pass.

## Tests

- Specs sit next to the file under test (`*.spec.ts`, `*.spec.tsx`) and run in the Rstest project `web`
  (jsdom, globals, the `@testing-library/jest-dom` matchers registered in `src/test/setup.ts`, and the Rsbuild config through `@rstest/adapter-rsbuild`).
- Use `FakeServerConnection` from `src/test/fake-server-connection.ts` for components; it records sent
  commands, lets the test emit events and statuses, and keeps the token in memory (`accessToken`, a token at the start;
  set it to `null` for a signed-out spec).
- The browser `WebSocket` and `RTCPeerConnection` are external I/O boundaries: stub them with `rs.stubGlobal` and fake timers.
- No spec prints "not wrapped in act": events from a fake go through `act` (`await act(async () => ...)` when they
  settle a promise), waits use `waitFor`/`findBy*` from `@testing-library/react` (never `rs.waitFor` in a spec that
  renders React), interactions go through `user-event`, and a spec that interacts or waits keeps `setTimeout` real (fake
  timers cover only the clock the code reads, never with `shouldAdvanceTime`). Read
  [references/testing.md](references/testing.md) before writing or fixing a component or hook spec.
- Specs that render the feed wrap it in `VirtuosoMockContext` (`renderApp` already does); the scrolling specs are described in [references/conversation-feed.md](references/conversation-feed.md).
- Specs render in English: `src/test/setup.ts` runs `initializeI18n('en')` before the specs and after each one. A spec of a translated detail calls `initializeI18n('pt')` or `('es')`.
- Every text the person reads comes from `useTranslation(<namespace>)`, never a literal in the component; the [i18n](../i18n/SKILL.md) skill holds the namespaces, key rules and the language choice.
- Target 100% coverage outside `components/ui`.

## Conversation state

- `conversationsReducer` is a pure reducer from `ServerEvent` to `ConversationsState` (`list` ordered by
  `updatedAt` desc, `agents`, and `byId` with `entryIds`, `entries`, `positions`, `start`, `state`, `loaded`,
  `configured`, `profilesLoaded`, `profiles`, `appliedSquad`, `customized`). The view holds a window of the history, ordered by position, from
  `start`. `conversation.history` replaces the window with the latest page, keeping only the entries already held
  past its end (published after the server read the page); `conversation.entries` puts an earlier page before the
  window when it ends where the window starts, and is ignored otherwise; `conversation.entry` replaces a held entry
  in place, places a new one by its position, and leaves out an entry before the window, which its page carries as
  it is now. A change that leaves a view as it was returns the same state. Events that carry no state
  (`models.list`, `efforts.list`, `question.rejected`, `error`, auth) leave it untouched; the settings sheet listens to them
  through `connection.onEvent`.
- State that only one feature reads (the board, usage, agent logins) lives in its own provider or hook, outside
  the conversations reducer.
- `ConversationsProvider` lives inside the router (`AppLayout`). It sends `conversation.list` on every `open`
  status, and navigates to `/c/<id>` on the `conversation.created` whose `requestId` it generated; the reducer does not add that conversation to the list, which only `conversation.list` and `conversation.updated` fill (the server sends them once the conversation is not a flagged draft). `startConversation(prompt)` seeds the composer of the new conversation; `sendInNewConversation({ text, attachments?, squadId?, conversationId? })` sends the message for real (into a draft conversation it creates when `conversationId` is absent) (see [references/home.md](references/home.md)).
  `ConversationView` sends `conversation.history` and `profiles.get` whenever the status is `open` or the
  conversation changes, `agents.list` while no agents are known, and `profiles.get` again on every `squads`, since a
  squad saved or deleted changes whether the conversation still matches the squad it applied. `useEarlierEntries` sends
  `conversation.entries` with `before: start` while `start > 0`, once per position, again after a lost connection;
  its `load` decides from refs, since Virtuoso's `startReached` keeps the callback it holds and may call it in the same
  tick as a click.

## Theme and motion

- `ThemeProvider` keeps the choice (`'light' | 'dark' | 'system'`, default `'system'`) in `localStorage`
  (`arc.theme`) and toggles the `dark` class on `<html>`; `system` follows `prefers-color-scheme` live.
  `packages/web-app/public/theme-init.js`, loaded by both entries' `index.html` (each Rsbuild config adds that folder to
  `server.publicDir`), applies the class before the first paint. `ThemeField` (a select) sits in Settings › General, and
  `ThemeToggle` (a shadcn dropdown menu) in the header of the hosted app's computers page, which has no settings hub. Style through the theme tokens so both modes work.
- Scrollbars are styled once, in the base layer of `index.css`, for every scrolling element: a thin floating thumb on a transparent track, from `--scrollbar-thumb` and `--scrollbar-thumb-hover`. A component adds no scrollbar styling of its own; `scrollbar-width` or `scrollbar-color` on an element turn the `::-webkit-scrollbar` rules off in Chromium, so those properties apply only where the pseudo-elements do not exist.
- Every animation sits behind `motion-safe:` or a `prefers-reduced-motion: no-preference` query; `index.css` holds the keyframes.

## Feature areas

Each area below has a reference with its components, states and exact texts. Read the reference before changing that area.

- **Preview**: the "Show preview" panel beside the chat, over `preview.*`, local or through a direct connection to the host (`src/preview/`: tunnel client, bridge, the proxy ticket request and the open-in-new-tab flow; `public/preview/`: the scripts of the preview origin). Read the `preview` skill when touching `components/preview/` or `src/preview/`. The list of task folders in the select follows the server's pushed `preview.targets`; the choice of a released folder moves to its project; `preview.reload` reloads the preview iframe on both proxy and tunnel transports. On a compact window the panel is the "Preview" section of the conversation (route `/c/:conversationId/preview`, pane `{ kind: 'preview' }`). The panel hands the composer of its own conversation a draft (`onDraft`, the `suggestion` of `ConversationView`, the same path as the `TeamIntro` suggestions) for "Ask to set up the preview" and "Request a fix" (which names the preview shown), whose texts come from `setUpPreviewPrompt` and `fixPreviewPrompt` in `components/preview/preview-prompts.ts`; the user reads and sends them; on a compact window handing over a draft also switches to the Chat section.
- **Home**: `/` without a conversation: the greeting, the composer that creates a conversation and sends its first message, the squad picker and the recent conversations. Read [references/home.md](references/home.md) when touching `HomePage`, `components/home/` or `sendInNewConversation`.
- **Hosts home**: `/` of the `p2p` build lists the hosts this browser opened, keeps one connection per host, shows each state and gathers their pending questions in one "Needs you" inbox. Read [references/hosts-home.md](references/hosts-home.md) when touching `pages/hosts-home-page.tsx`, `components/hosts/` or `connection/known-hosts.ts`.
- **Conversation list**: rows ordered by recency, Rename and Archive through `conversation.rename`/`conversation.archive`, an "Archived (n)" group, in-place `TitleInput`. Read [references/conversation-list.md](references/conversation-list.md) when touching the list or renaming.
- **Feed**: how each entry type renders, questions and the open question, the virtualized `FeedList` with stick-to-end and "Go to question", the streaming draft and the "Working…" indicator. Read [references/conversation-feed.md](references/conversation-feed.md) when touching `components/entries/`, question cards or feed scrolling.
- **Composer**: disabled until `open` and `configured`, Stop sends `turn.cancel`, prompt history, `@` file mentions, chunked attachments, voice recording, and the answer input of the question card. Read [references/composer.md](references/composer.md) when touching `components/prompt-input/` or the composer.
- **Mission board**: the conversation routes and `ConversationNav`, `ArtifactsProvider` and `useBoard`, the list and kanban views, the filters sheet, the create dialog, the artifact detail and frozen tasks. Read [references/mission-board.md](references/mission-board.md) when touching `artifacts/` or `components/artifacts/`.
- **Team presentation**: the feed is the history and the squad panel is the present moment; agent identity and `AgentMark`, `deriveTeam`, stations, focus, the panel layout, the squad route and presence. Read [references/team-presentation.md](references/team-presentation.md) when touching `components/squad/`, `components/agent/`, team state or agent colors.
- **Agent usage**: the header meters, the usage popover and the `quota.get` refresh cadence. Read [references/agent-usage.md](references/agent-usage.md) when touching `components/usage/`.
- **Agent logins, availability and first run**: `AgentAuthProvider`, `AgentAvailability` (one row per agent in the Agents section, with the sign-in of `AgentLogins` in the row of an installed one), the login state machine and the per-login toasts, and the `FirstRun` wizard. Read [references/agent-logins.md](references/agent-logins.md) when touching `components/auth/`, `components/first-run/` or `components/requirements/`.
- **Settings hub**: `/settings` and its sections, the layout and navigation on a wide screen and on a phone, the old-address redirects, the server settings fields by kind, drafts, "Save changes", the restart notice and "Restart now", the Discord "Test connection", the Squads section (list, editor, "Save as squad", "Apply squad") and the Skills section (list, detail, "Ask the CEO", `startConversation(prompt)`). Read [references/settings-hub.md](references/settings-hub.md) when touching `components/settings-hub/`, `components/server-settings/`, `components/squads/`, `components/skills/`, `components/settings/` or the squad controls of `SettingsSheet`.
