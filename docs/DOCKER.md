# Docker

Every release is published to Docker Hub as [`douglasjunior/agent-remote-control`](https://hub.docker.com/r/douglasjunior/agent-remote-control) (`linux/amd64` and `linux/arm64`) with the tags `X.Y.Z`, `X.Y`, `X` and `latest` ([build and release](build-and-release.md)). The image runs as the non-root `node` user and ships Git and the GitHub CLI.

**Agent CLIs**

- The image carries no agent CLI. When the container starts, the entrypoint installs the vendor's CLI of each agent listed in `ARC_AGENTS` (comma-separated: `claude`, `codex`, `copilot`, `cursor`, `antigravity`, `opencode`) into `/home/node/.local`: Claude Code with its official installer, Cursor and Antigravity with their install scripts, and Codex, Copilot and OpenCode with `npm install --global`. Each one is the latest version, and nothing pins a version or a checksum: the installer scripts of Claude Code, Cursor and Antigravity run as they are served and the npm packages come from the registry, so the container trusts those vendors and the registry exactly as a manual install does. An already installed CLI is kept; set `ARC_AGENTS_UPDATE=true` to install it again on startup.
- Settings › Agents of the web interface lists the agents, links to the install instructions of the missing ones and has "Check again" for a CLI installed while the container runs.
- By default the installation is lost when the container is recreated. To install each CLI only once, mount a volume at `/home/node/.local` (optional; it also keeps the installed versions fixed until you update them).

**Authentication**

Claude Code, Codex, Cursor and Antigravity keep their login in files, so mounting their configuration directories reuses the login of the host. Mount only the ones for the agents you use:

| Agent | Host path | Container path |
|---|---|---|
| Claude Code | `~/.claude` and `~/.claude.json` | `/home/node/.claude` and `/home/node/.claude.json` |
| OpenAI Codex | `~/.codex` | `/home/node/.codex` |
| GitHub Copilot | `~/.copilot` | `/home/node/.copilot` |
| Cursor | `~/.cursor` | `/home/node/.cursor` |
| Antigravity | `~/.gemini` | `/home/node/.gemini` |
| OpenCode | `~/.config/opencode` and `~/.local/share/opencode` | `/home/node/.config/opencode` and `/home/node/.local/share/opencode` |

GitHub Copilot may keep its login in the system keychain of the host, which the container cannot read. When you log Copilot in from the web interface or `/agent-auth` on a machine without a keychain (the container and WSL, for instance), the login keeps the token in a plain file under `~/.copilot/` (readable only by its owner), because Copilot has nowhere else to store it. Use `COPILOT_GITHUB_TOKEN` instead if you do not want a token on disk. Pass a token instead: `COPILOT_GITHUB_TOKEN` for Copilot and `GH_TOKEN` for the `gh` and `git` of the agents, for example `-e COPILOT_GITHUB_TOKEN="$(gh auth token)"`. The variables are read when the container is created.

The mounted files must be readable and writable by the container user, UID `1000` (`node`) by default. `/app/data` (the database, sessions and settings) and `/app/workspaces` (cloned repositories) hold the state worth keeping.

<details>
<summary><b><code>docker run</code></b></summary>

```bash
docker run -d --name agent-remote-control \
  --restart unless-stopped \
  -e DISCORD_ENABLED=true \
  -e DISCORD_BOT_TOKEN=your-discord-bot-token-here \
  -e DISCORD_GUILD_ID=your-server-id \
  -e ARC_AGENTS=claude,codex,copilot,antigravity \
  -e COPILOT_GITHUB_TOKEN="$(gh auth token)" \
  -e GH_TOKEN="$(gh auth token)" \
  -v arc-agents:/home/node/.local \
  -v arc-data:/app/data \
  -v arc-workspaces:/app/workspaces \
  -v ~/.claude:/home/node/.claude \
  -v ~/.claude.json:/home/node/.claude.json \
  -v ~/.codex:/home/node/.codex \
  -v ~/.copilot:/home/node/.copilot \
  -v ~/.gemini:/home/node/.gemini \
  douglasjunior/agent-remote-control:latest
```

Create `~/.claude.json` beforehand if it does not exist; otherwise Docker creates a directory with that name.

**Web interface in Docker.** The image serves the web app on the same port as the server (`WEB_STATIC_DIR=/app/packages/web/dist`). Publish the port (`-p 3000:3000`), open `http://localhost:3000` and read the access token with `docker logs agent-remote-control`; the published port is protected by that token and by the origin check, but anyone who obtains the token can run agents on the container, so bind it to `127.0.0.1` (`-p 127.0.0.1:3000:3000`) unless a reverse proxy sits in front. Set `WEB_ENABLED=false` to leave the web interface out. Settings that apply on restart are saved in `DATA_DIR`, so mount it as a volume; "Restart now" stops the container with exit code 75, which a restart policy (`--restart unless-stopped` or `on-failure`) starts again with the new values.

**Rootless Docker**

Check with `docker info | grep -i rootless`. The root of the container is your user on the host, so the mounted files only belong to someone the container can read when it runs as root. Add:

```bash
  --user 0:0 \
  -e HOME=/home/node \
  -e IS_SANDBOX=1 \
```

`IS_SANDBOX=1` lets Claude Code run in `bypassPermissions` mode as root.

**Host user other than UID 1000 (regular Docker)**

Files owned by another UID, such as `0600` tokens, are unreadable for `node`. Derive an image whose `node` user has your UID (`id -u`, here `1001`) and run it in place of the original:

```dockerfile
FROM douglasjunior/agent-remote-control:latest
USER root
RUN usermod -u 1001 node && groupmod -g 1001 node \
  && chown -R node:node /app/data /app/workspaces
USER node
```

</details>

<br />

<details>

<summary><b><code>docker-compose.yml</code></b></summary>

```yaml
services:
  agent-remote-control:
    image: douglasjunior/agent-remote-control:latest
    restart: unless-stopped
    # Rootless Docker: run as root, which is your user on the host
    # user: "0:0"
    environment:
      DISCORD_ENABLED: "true"
      DISCORD_BOT_TOKEN: your-discord-bot-token-here
      DISCORD_GUILD_ID: your-server-id
      ARC_AGENTS: claude,codex,copilot,antigravity
      COPILOT_GITHUB_TOKEN: ${COPILOT_GITHUB_TOKEN}
      GH_TOKEN: ${GH_TOKEN}
      # Rootless Docker only
      # HOME: /home/node
      # IS_SANDBOX: "1"
    volumes:
      # Optional: installs the ARC_AGENTS CLIs only once
      - arc-agents:/home/node/.local
      - arc-data:/app/data
      - arc-workspaces:/app/workspaces
      # Keep only the agents you use
      - ${HOME}/.claude:/home/node/.claude
      - ${HOME}/.claude.json:/home/node/.claude.json
      - ${HOME}/.codex:/home/node/.codex
      - ${HOME}/.copilot:/home/node/.copilot
      - ${HOME}/.cursor:/home/node/.cursor
      - ${HOME}/.gemini:/home/node/.gemini

volumes:
  arc-agents:
  arc-data:
  arc-workspaces:
```

Start it with `export COPILOT_GITHUB_TOKEN="$(gh auth token)" GH_TOKEN="$(gh auth token)"` followed by `docker compose up -d`. The [full-autonomy warning](../README.md) applies: the agents run inside the container with the credentials you mount into it.

</details>
