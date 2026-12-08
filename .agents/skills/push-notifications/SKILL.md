---
name: push-notifications
description: >
  Web Push sent by the host: the push module of the server (VAPID keys in DATA_DIR/push, the device subscriptions in
  SQLite, IPushSenderPort over the web-push package, IPushNotifierPort called by the web channel when a question opens
  or a turn ends, pruning, PUSH_ENABLED) and the page side in packages/web (one service worker per host under
  /push/<instance id>/, the manifest, the subscription flow and the notification click). Use when working with push
  notifications, the push commands, the service worker, VAPID keys or the web app manifest.
---

# Push notifications

> **Maintaining this skill**
>
> Update this document whenever the commands, the payload, the triggers, the pruning rule, the files or the page flow
> change.

Each host sends Web Push itself, with its own VAPID keys, straight to the push service of the user's browser. No
server of the project takes part. The push service sees metadata only: a payload carries a type and a conversation id.

## Server (`packages/server/src/modules/push/`)

- `VapidKeysService` keeps the key pair in `<DATA_DIR>/push/vapid.json` (mode `0600`, directory `0700`) through
  `ILockedFilesPort`, created once under the file's lock from `node:crypto` (P-256, the public key as the 65-byte
  uncompressed point, base64url). A file that is not a key pair is replaced; a new pair invalidates every subscription.
- `WebPushSenderAdapter` (`IPushSenderPort`) calls `sendNotification` of the `web-push` package with `VAPID_SUBJECT`
  (the project's URL, never an email), the TTL, the urgency and the topic. It never rejects: it returns the HTTP status,
  or `undefined` when the push service was not reached.
- `SqlitePushSubscriptionStoreAdapter` (`IPushSubscriptionStorePort`) keeps the `push_subscription` table: one row per
  endpoint (one per device), `failure_count` and `failing_since`. `save` upserts and clears the failures;
  `recordFailure` counts in one `SqliteTransactionService.run`.
- `IPushNotifierPort` is `NotifiersService`, which sends nothing while `PUSH_ENABLED` is off (the setting, labeled
  "Notifications", governs every notification the server sends). Otherwise it hands each notification to
  `PushNotifierService` and, while an app supervises the server (`ISupervisorPort.attached`), sends the supervisor
  message `notify { kind, title, body, conversationId }` with the English texts of `NOTIFICATION_TEXTS`, whatever the
  subscriptions; the desktop app shows it as a native notification (`notifications.ts`), writing the text of the `kind` in the language of the app (the `title` and `body` are for a kind it does not know): not while its window is focused
  on that conversation, and a click sends the renderer the path `/c/<conversation id>` through the preload bridge, which navigates with its router.
- `PushNotifierService` sends to every subscription. A question, a
  `setup`, a `login` and a `quota` are `urgency: high` with a TTL of 4 hours, a finished turn and a `failed` are `normal` with 1 hour; the `topic` is the first 32
  characters of the base64url SHA-256 of `<type>:<conversation id>`, so repeats collapse at the push service. A `2xx`
  clears the failures; `404`/`410` count one failure and the subscription is removed once it has `PRUNE_AFTER_FAILURES`
  failures spread over `PRUNE_GRACE_MS` (a fresh FCM subscription can answer `410` for a few seconds); `401`/`403` are
  logged as `push_keys_rejected` (the keys of the host are not the ones the device subscribed with); anything else is a
  `push_not_sent` warning. Logs name the push service's host, never the endpoint, which is a capability to push to the
  device.
- Triggers: `WebConversationEventsService` notifies `question` when a question opens (once per question id) and `turn`
  when a conversation goes from `queued`/`running` to `idle` with no question open. It also notifies when an agent stops: `setup`, `login` or `quota` (`high`, 4 hours) when a retry waits on an error that names a CLI that cannot start, a lost login or a usage limit (`classifyAgentFailure` in the push module; other errors the server retries on its own), and the same or `failed` (`normal`, 1 hour) for a failed response; a turn that already sent one of these sends no `turn` push when it ends.
- The three use cases (`GetPushConfigUseCase`, `RegisterPushSubscriptionUseCase`, `RemovePushSubscriptionUseCase`)
  serve `WebPushService` of the web module. Without `PUSH_ENABLED` the key is empty (no pair is created) and a
  subscription is refused.
- The protocol (`push.ts`) refuses a subscription whose endpoint is not `https` on a known push service
  (`PUSH_SERVICE_HOST_SUFFIXES`), so a device cannot make the host call an arbitrary URL.

## Commands

`push.key` answers `push.key` (`enabled`, `publicKey`). `push.subscribe` (`requestId`, `subscription` as the browser's
`toJSON()`) and `push.unsubscribe` (`requestId`, `endpoint`) answer `push.result`. The payload of a push is
`{ type: 'question' | 'turn', conversationId }` (`pushPayloadSchema`).

## Page (`packages/web-app`, worker in `packages/web/public`)

- `public/manifest.webmanifest` (`id`, `scope` and `start_url` at `/`, `display: standalone`, icons of 192 and 512 px
  and a maskable one of 512 px) is linked from `index.html`; the CSP of the p2p-server allows `manifest-src` and `worker-src` from `'self'`.
- The icons are drawn in `public/icons/icon.svg` (the favicon and the `any` icons) and `icon-maskable.svg` (full bleed, the
  mark inside the maskable safe zone, also the Apple touch icon). Change the SVG, then run `pnpm --filter
  @agent-remote-control/web icons`, which renders the PNGs with `@resvg/resvg-js`; commit both.
- `public/push-sw.js` is one script registered once per host with the scope `/push/<instance id>/` (`/push/local/` for
  a build that serves the page itself). The servers answer it with `Service-Worker-Allowed: /push/`, so the scope can
  be wider than the script's directory. Each host has its own registration because a registration holds one
  subscription bound to one key. The worker writes the three languages of the push texts (the `TEXTS` table) and reads
  the language of the interface from the `arc-language` cache that the pages keep (see the [i18n](../i18n/SKILL.md) skill),
  falling back to the browser's language and to English.
- The page waits on `registration.active`: `navigator.serviceWorker.ready` never resolves for a scope that controls no
  page. It subscribes only after a click ("Notify me on this device", hidden where the host shows notifications
  itself: `nativeNotifications` of the desktop app's host), sends `push.subscribe` over the connection every
  time it opens, and the worker re-subscribes on `pushsubscriptionchange`.
- The worker shows the notification from the type (the title and body are English, like the rest of the interface), and
  a click opens `/i/<instance id>/c/<conversation id>` (`/c/<conversation id>` without an instance).

## Limits of the push services

- A payload holds at most 3993 bytes (one more answers `400` on Chromium and `413` on Firefox); the urgency stays within
  `high`, `normal` and `low`, since Chromium answers `400` to `very-low`.
- A subscription of a registration is bound to one key, so each host needs its own registration. A fresh FCM
  subscription can answer `410` for a few seconds, hence the grace period before pruning.
- Delivery takes about 1 s on Chromium and 0.4 s on Firefox, and a push to a closed browser arrives when it starts again.
- Safari on iOS delivers Web Push only to a web app added to the Home Screen, with a manifest of `display: standalone`
  and a permission request from a user gesture.

## Testing

- Server: fakes implement the ports (`FakePushSender`, `FakePushSubscriptionStore`, `FakePushNotifier`); `rs.mock` only
  stands in for the `web-push` package.
- Web: `PushManager`, `ServiceWorkerContainer` and `Notification` are external I/O boundaries, stubbed with
  `rs.stubGlobal`; the worker script is loaded with a fake `self`.
- Still to verify: Safari on iOS from the Home Screen on a real iPhone, Edge, Safari on macOS and Android, and delivery
  while the machine sleeps.
