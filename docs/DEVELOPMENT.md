# Development

## Prerequisites

- **Node.js** `>=24`
- **pnpm**: the repository pins its version in the `packageManager` field, so `corepack enable` is enough.
- **Git** installed and configured

## Running from source

```bash
git clone https://github.com/douglasjunior/agent-remote-control.git
cd agent-remote-control
pnpm install                 # pnpm is pinned through the packageManager field
cp .env.example .env         # then set DISCORD_BOT_TOKEN to use the Discord bot
pnpm dev                     # server and web interface together
```

To use the browser, follow [Web interface](WEB.md), and [Remote access](WEB.md#remote-access) to reach it from another network. To use Discord, invite the bot to your server ([step by step](DISCORD.md#step-4-invite-the-bot-to-the-server)), send it a DM or mention it in a channel, pick the agent, model and effort from the numbered menu, and watch your task run.

> [!WARNING]
> **The agents run with full autonomy on the host machine.** Claude Code runs in `bypassPermissions` mode, Copilot with `allow_all`, and Codex and Cursor without approvals or sandbox. Anyone who can message the bot can execute commands with your credentials. Keep the bot in a **private server** with people you trust, and consider running it on a dedicated machine, VM or container. The same applies to the **web access token**: whoever has it can run agents on the host, so never share it or expose the server port to untrusted networks.

## Everyday commands

Start the NestJS application in watch mode:

```bash
pnpm dev:server
```

To run the desktop app (an Electron window and tray around the same server, rendering the app of `packages/web-app`), build everything, start the renderer's dev server on port 5174 (hot reloading) and start Electron:

```bash
pnpm dev:desktop
```

The window is a renderer that reaches the server over a WebSocket at an address the app hands it, so the server listens on the port it used last, or on a free one when another program holds it. The View menu has "Toggle React Grab" in development. The first launch asks where to keep your projects. The server runs as a child process with its data in the app's user data folder (`Agent Remote Control Dev` under `~/.config`, `~/Library/Application Support` or `%APPDATA%`).

To build an installer of the desktop app for this machine (downloads the pinned Node.js, so it needs internet access), see [Build and release](build-and-release.md):

```bash
pnpm package:desktop
```

To build and run the production bundle:

```bash
pnpm build
pnpm start:prod
```

The project targets **100% unit test coverage** of executable production code lines, with end-to-end (e2e) tests for the entry points:

```bash
# All commands run from the repository root and apply to every package in `packages/`
pnpm test        # unit tests
pnpm test:cov    # unit tests with a coverage report
pnpm test:e2e    # end-to-end tests
pnpm ts          # TypeScript static type checking
pnpm lint        # static analysis with ESLint
pnpm format      # formatting and autofix via ESLint
```
