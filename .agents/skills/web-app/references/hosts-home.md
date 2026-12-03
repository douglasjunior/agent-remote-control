# Hosts home

> **Maintaining this reference**
>
> Update it whenever the home screen of the hosted web app changes: where the list comes from, the connections it
> holds, the states, the inbox or the links into a host.

The `p2p` build serves two pages from one bundle. Under `/i/<instance id>` it is the app of one host (see the
connection section of [../SKILL.md](../SKILL.md)). On any other path (`/`) it is `HostsHomePage`, chosen in `main.tsx`
from `instanceIdFromPath(location.pathname)`: no router, no `ConnectionProvider`, and plain `<a href>` links, so
opening a host or a conversation loads that host's own app with its routes under `/i/<instance id>/`. The other builds
never render it. The connection badge of a host's app links back with "All your computers" whenever the transport is
not the WebSocket.

## The list

- `KnownHostStore` (`connection/known-hosts.ts`) derives the hosts from `localStorage`: one per
  `arc.remote.<instance id>.fingerprint` that derives its instance id (`isFingerprintOf`), with the name in
  `arc.remote.<instance id>.name` (trimmed, at most 60 characters, none gives `Computer <first 6 characters of the id>`) and
  `hasToken` from `arc.accessToken.<instance id>`. `list()` is ordered by the name shown, `rename` and `remove` (token,
  fingerprint and name) change it. Every access is wrapped in `try/catch`; blocked storage lists nothing.
- A host is added by opening its link (or scanning its QR code): `readRemoteLink` and `AccessTokenStore.load` keep the
  fingerprint and the token of the link, which is all the list needs.

## Connections and the inbox

- `useHostConnections(hosts, create)` holds one `IServerConnection` per host that has its token (`createHostConnection`
  makes a `WebRtcServerConnection` over `tokenStoreOf(instanceId)`; specs pass `FakeServerConnection`s). It connects
  when a host appears, disconnects it when the host leaves the list and every connection when the screen unmounts, and
  returns `HostLive` per instance id: `status`, `transport` and `questions`.
- On every `open` and on every `conversation.entry` whose entry is a `question` (asked or closed, in any conversation:
  the host broadcasts entries to every authenticated connection) it sends `questions.pending`, and keeps the
  `questions` of the `questions.pending` answer. A status other than `open` empties them.
- `NeedsYouInbox` lists the questions of every host with `host name · conversation title`, `<asker> asks` and the text,
  the oldest first (`askedAt`), each a link to `/i/<id>/c/<conversationId>`; empty it says "Nothing is waiting for you."

## States

`hostState` turns the status into the badge of `HostCard`:

| Status | Badge |
| --- | --- |
| no token kept, or `unauthorized` | Needs sign-in (open the host to enter the token again) |
| `connecting` | Connecting… |
| `open` | Online, or Online, through a relay when the transport is `turn` |
| `closed` | Offline (a host whose process dies is marked so about 6 s later: the ICE consent timeout) |
| `incompatible` | Needs an update |
| `untrusted` | Not trusted |

`HostCard` has the "Open <name>" link, "Rename <name>" (the in-place `TitleInput`) and "Remove <name>" behind an
`AlertDialog` ("Keep it" / "Remove").
