# Privacy policy

Agent Remote Control (ARC) runs on your computer. This page describes what data it handles and where that data goes.

## What stays on your machine

ARC keeps its data in a folder on your computer: your conversations, prompt history, boards of features and tasks, settings, skills and the access token of the web interface. The projects it creates live in the folder you choose. Nothing in this data is sent to the author of ARC, and ARC has no account, analytics or telemetry of its own, except for the connection report of remote access described below.

## Agent CLIs

ARC starts the agent command-line tools you installed (Claude Code, Codex, GitHub Copilot, Cursor, Google Antigravity, OpenCode). Each one talks to its own vendor under your own account or API key, so what you send to an agent, and the files it reads, are governed by that vendor's terms and privacy policy. ARC does not provide or bill for AI usage.

## Remote access

Remote access is optional. When you turn it on, ARC connects to the signaling server you configured in Settings, which introduces your phone or browser to your computer. Messages then travel between the two devices over an end-to-end encrypted connection and do not go through that server. The server operator can see connection metadata such as IP addresses. You can host your own signaling server. See [remote access](docs/remote-access.md).

Whenever a remote data channel opens, the page tells the signaling server that it opened and reports its path as
direct, relayed or unknown. The operator can enable delivery of handshake events to a private dashboard. Delivery is
off by default. An event includes a SHA-256 hash that identifies the connection, the path and the UTC time. It
includes no network address, instance ID or access token.

## Push notifications

If you enable notifications on a device, the notification is delivered through the push service of that device's browser vendor, as with any web push.

## Updates

The desktop app checks GitHub Releases for new versions, which exposes your IP address to GitHub as any download does. Microsoft Store builds are updated by the Store.

## Discord

If you set up the optional Discord bot, messages you send to it pass through Discord under Discord's terms.

## Contact

Questions or concerns: open an issue at <https://github.com/douglasjunior/agent-remote-control/issues>.
