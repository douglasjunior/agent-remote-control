# Web interface

A browser interface to chat with the agents without Discord. The interface lives in `packages/web-app`, and `packages/web` is the browser entry that builds it; it talks to the server over a WebSocket at `/ws`.

1. **Start the server** (`pnpm dev:server`, or `pnpm dev` to start the server and the web app together).
2. **Read the startup banner** the server prints, apart from its logs: a QR code, the link to open (with remote access off, your LAN address, so a phone on the same Wi-Fi can scan it) and the access token. The token is also in `DATA_DIR/web/access-token`. In Docker, run `docker logs <container>`.
3. **Open the web app** and paste the token on first use. A `#token=<token>` fragment in the URL also works; it is stored and removed from the address bar.

**Other devices of your network.** With **Listen on** (`HOST`) at `0.0.0.0`, Settings › Network shows, right below that field, one link per IPv4 address of the server's machine (a Wi-Fi and a wired network each have their own), each with a QR code and a copy button, already carrying the access token: keep them private. A page on the server's machine (the desktop app, or a browser opened on `localhost`) is the only one that gets them; the server refuses them to a page on another device or over remote access. The links follow the address the server listens on now: a saved change of **Listen on** says it applies after the restart, and a machine with no network address says so instead of a link. The desktop app listens on `127.0.0.1` until you change it, and starts the server on the port it used last unless another program took it, so the links and their QR codes survive restarts.

Conversations are listed in the left sidebar, where each one can be renamed or archived from its menu; archived ones move to a collapsed group at the end of the list and still open. The book icon in the header opens the **skills** the agents read, with the roles each one is listed for and its full content; a custom skill has an "Ask the CEO" button that opens a conversation asking for a change to it, and a Delete button. Each skill an agent reads or writes shows in its activity, in the web feed and in the Discord thread, and the squad panel shows the agent, model and effort of each role. The gear icon opens the **settings**: the Discord bot token (with a button that tests it before saving), the remote access, the timeouts and limits, the speech-to-text and the language agents write to you in, each showing whether its value was saved there, comes from an environment variable or is the default (see [Configuration](CONFIGURATION.md)).

The **Settings** button of a conversation (the gear in its squad panel) sets the agent, model and effort of every role, or of one role at a time. A **squad** saves those choices for the whole team: pick one in "Apply squad" and every role it sets takes its agent, model and effort, while the roles it leaves out stay as they are; you can still change any role afterwards, and the sheet then shows the squad as customized. "Save as squad" turns the conversation's choices into a new squad, and "Manage squads" (also on the settings page) opens the squads page, where each squad is created, edited or deleted. The squad marked "Default for new conversations" is what every new conversation starts with; without one, a new conversation takes the choices of the most recently configured one. Editing a squad later leaves the conversations that applied it as they are.

**First run.** Until an agent is signed in, the web app opens a short wizard: it checks the tools the projects use, Git, Node.js 24 or newer and pnpm 10 or newer, saying how to install a missing or old one (on macOS a page on the server's computer can open the Xcode Command Line Tools installer there; Settings › General shows the same check), lists the agents found, links to the install instructions of the missing ones and signs in to one, turns on remote access to show the QR code that pairs a phone (a step left out on a page opened from another device), and suggests first messages for the CEO (choosing one opens the home screen with the text in the composer, ready to edit and send). You can skip it; the choice is remembered in the browser. Settings › Agents lists each agent CLI as installed (with its version) or not installed (with a link to its install instructions), and "Check again" looks for them again.

**Projects and preview.** The CEO creates a project from a template when you ask for it (for example "create a web app"): today the **Web app** (Vite, React, React Router, Tailwind CSS and shadcn/ui, in `packages/server/templates/web-app`). The server copies it into `WORKSPACE_DIR/<name>`, starts a repository on `main` with a first commit and runs `pnpm install --frozen-lockfile` there, so Node.js and `pnpm` must be available on the machine that runs the server (the Docker image enables pnpm through Corepack). The monitor icon in the conversation header opens the **preview** beside the chat: it starts the chosen app of the project, with the services it needs, on free ports of `127.0.0.1` and shows it in a frame, with the address of the page (which you can edit), back and reload; the menu at the end of its bar opens the page in a new tab. Drag the line between the preview, the chat, the squad panel or the conversation list to resize them, and double-click it to go back to the default width; in a window too narrow for a panel beside the chat, it opens over the chat. A project that is not from a template needs its preview recorded by an agent: its setup steps (installing dependencies, say) and its services, each front a preview of its own, the backends they call and the databases (a compose service included), which start once however many fronts use them. Ask the CEO to set up the preview, or use the button the panel offers: the Tech Lead records it, only when you ask or a preview fails, and the server never guesses a package manager. "Preview commands", in the same menu, shows the commands of each setup step and service, which you can change (running `npm run lint && npm start` instead of `npm start`, say); saving starts the running previews again with them. The Tech Lead keeps them when it fixes the preview later: it records from the preview it read, and if you saved in the meantime its recording is refused and it starts again from yours. Likewise, if the preview changes while you edit, the dialog offers to load the latest, dropping your edits. Credentials and other settings a service needs (reCAPTCHA, Firebase or Stripe keys, say) go in "Variables", in the same menu, never in the chat or in a command: its form has one block per service with a key on the left and its value on the right, in plain text, and you can add, edit and delete rows. The Tech Lead adds the keys a service needs and tells you to fill them in; while a key has no value the menu shows a marker and the form highlights the key, and a key left empty is not passed, so the app's own default applies. The values are stored in the database in the data folder, which only your account can read, and are passed as environment variables to every process of the service (its cleanup, preparation, start and build commands) and to nothing else, setup steps and the agents' own shells included; agents see which keys exist and whether each has a value, never a value, and ARC hides the values in the preview's output. Saving restarts only the services whose variables changed, in the project and in its task folders, and leaves the others running. The preview runs the project without changing its files: every service listens on a port the server picks, a front reaches its backend through its dev server, and each command gets `ARC_PREVIEW_NAME`, a name of its folder, so a task folder's database or compose project stays apart from the project's. When the project cannot run that way (a fixed port in its compose file, say), the agent tells you the change it needs, which becomes a task once you agree. A service can have a cleanup that runs before every start and clears what a run that ended without its own cleanup left, such as the container of a crashed run, and a preparation that runs after the services it depends on are ready and before it starts, such as the migrations of its database. Every command of a preview gets the variables your login shell exports, and with zsh or bash it runs in that shell with the functions and aliases of its startup files (a version manager such as nvm included), as in your terminal; the agents get the same variables, tokens your startup files export included, as a CLI you open in a terminal does; the server's own settings never reach them. The server reads them when it starts; when the functions cannot be loaded, a notice says why. A project with several apps shows a select to switch between them. Over remote access the preview shows the built app, which loads faster; an app without a build command opens with live reload, and the select says which ones do. While the app starts, and after a failure, the panel shows a timeline of the setup steps and of each service's phases (cleaning up, preparing, starting, building), each waiting, in progress, done or failed; opening one shows its log, live. The first failure the app suffers opens by itself, with "Request a fix", and "Try again" starts again what failed. It stops after `PREVIEW_IDLE_TIMEOUT_MS` without the panel open and when the server stops, and an open panel starts it again.

| Mode | Command | URL |
|---|---|---|
| Development | `pnpm dev:web` | `http://localhost:5173` |
| Production build | `pnpm build && pnpm preview:web` | `http://localhost:5173` |
| Production (server) | `WEB_STATIC_DIR=packages/web/dist`, the server serves the build on `PORT` (the Docker image does) | `http://localhost:3000` |
| Production (nginx) | nginx serving `packages/web/dist` | your domain |

Rsbuild (`dev` and `preview`) proxies `/ws` and `/health` to the server, using the `PORT` from the root `.env` (default `3000`), so the browser sees a single origin and the server's origin check passes. If the web app reaches the server directly instead, list its origin in `WEB_ALLOWED_ORIGINS`.

**nginx example**

```nginx
server {
  listen 80;
  server_name arc.example.com;

  root /srv/agent-remote-control/web;   # a copy of packages/web/dist
  index index.html;

  location / {
    try_files $uri /index.html;
  }

  location /ws {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
  }

  location /health {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
  }
}
```

| Variable | Description | Default |
|---|---|---|
| `WEB_ENABLED` | Set to `false` to leave the web channel out of the server | `true` |
| `WEB_ACCESS_TOKEN` | Access token; generated into `DATA_DIR/web/access-token` when empty | *(generated)* |
| `WEB_ALLOWED_ORIGINS` | Extra origins (comma-separated, such as `https://arc.example.com`; the desktop app passes `app://arc`) allowed to open the WebSocket | *(same origin only)* |
| `WEB_UPLOAD_MAX_MB` | Largest file a message from the web may attach, in MB (up to `1024`) | `10` |
| `WEB_MAX_ATTACHMENTS` | Files a message from the web may attach (up to `100`) | `10` |
| `PUSH_ENABLED` | Set to `false` to send no notification: no push to the devices that subscribed and, under the desktop app, no native notification (see [Push notifications](#push-notifications)) | `true` |
| `WEB_STATIC_DIR` | Directory with the built web app (`packages/web/dist`); the server serves it on `PORT`, at the same origin as `/ws`. The Docker image sets it | *(not served)* |


## Remote access

Reach your server from any browser in the world, with no port to open on your router and no VPN. Remote access is **off by default**. Turn it on from the first-run wizard, the "Open on another device" dialog or Settings › Network, choosing the signaling server it goes through, or set `REMOTE_URL` and `REMOTE_ENABLED=true` in the environment. The startup banner then shows the link as a QR code and as text:

```text
<REMOTE_URL>/i/<instance id>#fp=<certificate fingerprint>&token=<access token>
```

Opening it loads the web app from the signaling server, which introduces your browser to your server. The browser reports the path to the signaling server once the data channel opens. The browser and your server talk over a WebRTC data channel, directly when the networks allow it and through a TURN relay when they do not, encrypted end to end either way. The connection badge in the header shows which of the two carries it (or the WebSocket, for the local web interface).

- **Keep the link private.** It carries the access token, like a `#token=` link.
- **Pair a phone with a QR code.** The "Open on another device" button in the top bar (and Settings › Network) shows the code once remote access is on, and from a conversation the phone opens that same conversation: scan it with the phone's camera and the page opens already signed in. The code is drawn by the web app itself, so the link goes to no other service.
- **The link pins your server.** The page refuses any server that does not present the certificate whose fingerprint the link carries, and the instance id derives from that certificate, so not even the signaling server can stand in for yours.
- **The token stays between the browser and your server.** Before your server spends anything on a browser, the browser proves it holds the token with a code bound to its own certificate, which the signaling server relays without learning the token. Each wrong proof makes the next ones from the same address wait longer.
- **Kept on from afar.** A device that reaches ARC through remote access cannot turn it off or move it to another signaling server, since that would cut it off at once: the form is locked there and says so. Change it from the computer that runs ARC or a device on its network.
- **A strong token is required.** Remote access stays off when `WEB_ACCESS_TOKEN` holds fewer than 32 characters; leave it empty to use the generated one.
- **The link survives restarts.** The certificate and its key live in `DATA_DIR/remote`; delete that folder for a new link.

> [!IMPORTANT]
> **Remote access trusts the operator of the signaling server.** The page that opens the link comes from `REMOTE_URL`, and whoever operates that server could serve a page that reads the access token. That is why `REMOTE_URL` has no default: point it at a server you trust, or [host your own](remote-access.md).

**Public signaling server.** The author of this project runs a public signaling server, with a TURN relay, that anyone may use **at their own risk**. The first-run wizard, the share dialog and Settings › Network offer it as "ARC's public server", through one form that is the same in all three; choosing it while remote access is on saves at once, and while it is off nothing is saved until you turn remote access on:

```env
REMOTE_URL=https://arc-p2p-server.arc.douglasjunior.work
```

It stores nothing: it has no database, it keeps the servers online and the connections being negotiated in memory only, and it never sees your conversations, which travel end to end encrypted between your browser and your server, through the relay included. Its logs record only connection events, such as instance ids and the addresses its rate limits refuse, never your access token or your messages.

> [!WARNING]
> **Disclaimer.** The public signaling server and TURN relay are provided free of charge, "as is", without warranty of any kind, express or implied, including availability, capacity, performance, security or fitness for a particular purpose. They may be changed, rate limited, suspended or shut down at any time, without notice. Using them means trusting their operator with the page that reads your access token, which controls agents that run commands on your machine. In no event shall the author be liable for any claim, damage or other liability, including unauthorized access to your machine, loss of data or interruption of service, arising from or in connection with their use. If you do not accept these terms, do not use them: [host your own](remote-access.md).

| Variable | Description | Default |
|---|---|---|
| `REMOTE_ENABLED` | Set to `true` to reach this server through the signaling server | `false` |
| `REMOTE_URL` | HTTPS URL of the signaling server that introduces browsers to this server and serves the web app of the link; plain HTTP only for `localhost` | *(required with remote access)* |

[Self-hosting the signaling server and the TURN relay](remote-access.md) covers `packages/p2p-server`, coturn and their deployment with CapRover.

## Push notifications

A device can get a notification when an agent asks you a question, a turn ends, or an agent stops because its CLI cannot start, it needs a login, hit its usage limit or failed, even with the page closed. Open **Settings > General** on the device and choose **Notify me on this device**: the browser asks for the permission and subscribes to the push service of its vendor. The server sends each push itself, signed with its own keys (kept in `DATA_DIR/push/vapid.json`); no server of this project takes part. A push carries only a type and a conversation id, so the push service of the vendor sees metadata and never content. Set `PUSH_ENABLED=false`, or turn **Notifications** off in the settings, to send nothing: neither push nor the desktop app's own notifications. [Remote access](remote-access.md#push-notifications) lists the hosts the server calls.
