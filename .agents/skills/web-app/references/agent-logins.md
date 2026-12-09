# Agent logins

## Where they show

`AgentAuthProvider` (`components/auth/`) wraps the app inside `AppLayout`: it owns the login state and the toasts and offers
them through `useAgentAuth()` (the `useAgentAuthStatus` view plus `needsLogin`, true while an agent is `unauthenticated`,
and `showLoginOf`, see Toasts).

- `AgentLogins({ agentId })` is the sign-in of one installed agent: the account detail, a "Logged in", "Not logged in" or
  "Unknown" badge and an "Authenticate" or "Re-authenticate" button, and under it the `AgentLoginCard` of a login in
  progress. It says "Checking the login…" until the first `auth.status`, and shows nothing for an agent with no CLI
  login. `AgentAvailability` puts it in the row of each installed agent (see Availability below and
  [settings-hub.md](settings-hub.md)).
- The header has no logins control. The settings gear (named "Settings, agent login needed" meanwhile) carries a red dot
  while `needsLogin`.

## State

`useAgentAuthStatus` holds the state outside the conversations reducer, which passes `auth.status`, `auth.status.failed` and `auth.login` through unchanged.

- It sends `auth.status` when the status becomes `open`, every `AUTH_REFRESH_MS` (5 minutes) while the tab is visible, and on returning to the tab when the answer is that old.
- It keeps the agents (`null` until the first answer; `auth.status.failed` keeps the last answer) and a login state per agent: `idle`, `starting`, `waiting` (link and optional one-time code), `prompt` (the CLI waits for a code pasted from the browser), `verifying` or `failed` (reason, and `seen` once the user has seen it).
- `completed` and `cancelled` return to `idle`; `completed` also calls the hook's `onCompleted` and sends `auth.status` with `refresh: true`.
- Actions: `login`, `submitCode` (`auth.input`), `cancel` and `markFailureSeen` (sets `seen` on a `failed` state, which keeps the reason).
- After a code is sent the login state is `verifying`: the card shows a spinner with `Checking the code…` and the toast says the same, until `completed`, `failed` or a new `prompt`; a `prompt` that arrives while verifying means the code was not accepted, so the card shows an alert above the input.

## Toasts

- An agent that is not logged in is a state, shown where it stays: the red dot of the header's settings gear (labeled "Settings, agent login needed") and the Agents section with its Authenticate button. It has no toast.
- A login the user started follows the user in one toast per agent (`auth-<agentId>`), derived from its state, unless a component that shows that agent's login is on screen: `AgentLogins` (Settings › Agents and the first-run wizard) calls `showLoginOf(agentId)` while mounted, and the provider counts them. Sonner updates the toast of an id in place, keeping what an update leaves out, so every state sets each option (`description`, `action`, `closeButton`, `dismissible`, `onDismiss`).
- A login in progress (`starting`, `waiting`, `verifying`, `prompt`) has `duration: Infinity` and `dismissible: false`: it holds the link and the code.
- A failed login says why, with Try again and a close button (labeled "Close", the `closeButtonAriaLabel` of the `Toaster`), until the failure is seen: `markFailureSeen` sets `seen` on the failed state when its toast is closed or removed, or when `AgentLogins` shows it. The state keeps the failure, so the Agents section shows why until the next login, and a later login, from any page or device, replaces the toast.
- A completed login is thanked once (`onCompleted`) in a toast of its own (`auth-<agentId>-logged-in`) that leaves by itself, unless the login is on screen.
- Nothing is shown before the first answer.
- The toast text follows the login state: starting; the link ("Open login page", `target="_blank"`, `rel="noopener noreferrer"`, rendered only for `https:` URLs by `safeLoginUrl`) with the one-time code and its copy button and a Cancel action; for a pasted code, an "Enter code" action that navigates to `/settings/agents` (with `returnTo`, as any link into the hub); and, for a failure, the reason and Try again.
- Every toast action goes through `keepToast`, which prevents the click's default: sonner removes a toast 200 ms after an action click otherwise, and the login state, not the click, decides what the toast shows next.
- The code the browser shows is typed in the `AgentLoginCard` of the Agents section, not in the toast: an input inside a toast that cannot be dismissed loses focus on every toast update. For the same reason a toast carries a single action button (sonner ignores `cancel` on a toast that is not dismissible), so Cancel on the code toast is a button in its description.

## Availability

The app installs no agent CLI. `useAgentAvailability()` (`components/auth/`) returns `agents` (`null` until the first
`agents.availability`) and `checkAgain()` (`agents.availability { refresh: true }`); it asks when its component mounts
(the Agents section opens, or the wizard shows the step) and when the connection opens, and holds the answer in the
component, not in a provider.

`AgentAvailability` shows one row per agent: its name and an "Installed" or "Not installed" badge. A missing agent has
"How to install", a link to `instructionsUrl` (`target="_blank"`, `rel="noopener noreferrer"`; the desktop app's
navigation guard sends it to the browser), and "Check again". An installed agent has `<AgentLogins agentId />` in its
row, with no instructions.

## First run

`FirstRun` (`components/first-run/`, rendered by `AppLayout`) is a wizard dialog that opens once, when the first
`auth.status` has no `authenticated` agent and `localStorage` `arc.firstRunDismissed` is not `true`. It stays open when an
agent signs in meanwhile. "Skip setup", "Done", the close button and a suggestion of the last step set the flag.

| Step | Content |
|---|---|
| 1 Requirements | `MachineRequirements` (`components/requirements/`, also in Settings › General as `MachineToolsSection`), over `useRequirements`: `requirements.get` when it shows, one row each for Git, Node.js (with the version found) and pnpm, OK or what it is for followed by the server's `hint`, "Install the Command Line Tools" when the report lists `xcode-clt` (the server lists it only for a page on its own machine; `requirements.install`, then "Finish the installer window…"), "Check again" (`refresh`). Away from the server's computer (`onServerMachine` false) the texts name "the computer that runs ARC" |
| 2 Agent | `AgentAvailability`, the same rows as Settings › Agents (install state, instructions, "Check again", sign-in) |
| 3 Phone | Only on the server's computer (`onServerMachine`); elsewhere the wizard has three steps. `PhoneStep`: `RemoteAccessForm` always (the "Remote access" switch, the choice between "ARC's public server", recommended and selected while no other address is saved, and "My own server" with its address field, and the trust note with a "Learn more" link; the share dialog and Settings › Network use the same form), and `RemotePairing` below it while a remote link exists. The switch saves at once (`settings.set` with `REMOTE_ENABLED` and `REMOTE_URL`; off saves only `REMOTE_ENABLED`), so Next and Back only move between steps. While on, picking the public server saves it, and a typed address saves when the field loses focus or on Enter. An address that does not check keeps the switch off and shows the error under the field; a server refusal shows its message. The form shows what the server saved; only a choice or address being edited differs from it, and a typed address not yet saved while on reads "Not saved yet". A successful save clears the edit, so the form follows the saved values again (`useSaveSettings` does the request correlation). |
| 4 Start a conversation | `StartStep`: three suggested first messages (what the CEO can do, including creating a new app). Choosing one closes the wizard and navigates to `/` with `homeFocusState(text)`, so the home composer holds the text, focused and not sent |

`renderApp(path, { firstRun: true })` leaves the wizard enabled; specs otherwise start with it dismissed.
