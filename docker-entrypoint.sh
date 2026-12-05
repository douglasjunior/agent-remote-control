#!/bin/sh
# Makes the agent CLIs listed in ARC_AGENTS (comma-separated: claude, copilot, cursor,
# antigravity, opencode) available in ~/.local, then starts the application. An already available CLI is
# kept unless ARC_AGENTS_UPDATE=true. It also installs speech recognition (the model) when
# STT_PROVIDER is whisper-cpp.

install_agent() {
  binary="$1"
  shift
  if [ "$ARC_AGENTS_UPDATE" != "true" ] && command -v "$binary" >/dev/null 2>&1; then
    return
  fi
  echo "[entrypoint] Installing $binary"
  if ! "$@"; then
    echo "[entrypoint] Failed to install $binary, continuing without it" >&2
  fi
}

for agent in $(echo "$ARC_AGENTS" | tr ',' ' '); do
  case "$agent" in
    claude) install_agent claude sh -c 'for binary in /app/node_modules/@anthropic-ai/claude-agent-sdk-linux-*/claude /app/node_modules/.pnpm/node_modules/@anthropic-ai/claude-agent-sdk-linux-*/claude; do [ -x "$binary" ] && ln -sf "$binary" "$HOME/.local/bin/claude" && exit 0; done; exit 1' ;;
    copilot) install_agent copilot npm install --global --prefix "$HOME/.local" @github/copilot ;;
    cursor) install_agent cursor-agent bash -o pipefail -c 'curl -fsSL https://cursor.com/install | bash' ;;
    antigravity) install_agent agy bash -o pipefail -c 'curl -fsSL https://antigravity.google/cli/install.sh | bash' ;;
    opencode) install_agent opencode npm install --global --prefix "$HOME/.local" opencode-ai ;;
    *) echo "[entrypoint] Unknown agent '$agent' in ARC_AGENTS" >&2 ;;
  esac
done

# The server's speech setup downloads the whisper.cpp model when it is not available yet; audio is sent to the agent
# as an attachment until then. whisper-cli and ffmpeg come with the image.
if [ "${STT_PROVIDER:-whisper-cpp}" = "whisper-cpp" ]; then
  node /app/packages/server/dist/install-speech.js || echo "[entrypoint] Installing speech recognition failed, audio will be sent to the agent as an attachment" >&2
fi

exec "$@"
