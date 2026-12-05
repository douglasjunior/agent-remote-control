#!/bin/sh
# Makes the agent CLIs listed in ARC_AGENTS (comma-separated: claude, codex, copilot, cursor,
# antigravity, opencode) available in ~/.local, then starts the application. An already available CLI is
# kept unless ARC_AGENTS_UPDATE=true. It also downloads the speech-to-text model when
# STT_PROVIDER is whisper-cpp.

# The server installs the agents itself, the way its settings page does: Claude Code and Codex from its own
# dependencies, the others with npm or their vendors' scripts, into AGENT_TOOLS_DIR (~/.local).
if [ -n "$ARC_AGENTS" ]; then
  node /app/packages/server/dist/install-agents.js || echo "[entrypoint] Installing the agents failed, continuing" >&2
fi

# Downloads the whisper.cpp model used for audio transcription when it is not available yet.
if [ "${STT_PROVIDER:-whisper-cpp}" = "whisper-cpp" ] && [ -z "$STT_MODEL_PATH" ]; then
  model="${STT_MODEL:-small}"
  model_file="${DATA_DIR:-/app/data}/models/ggml-$model.bin"
  if [ ! -f "$model_file" ]; then
    echo "[entrypoint] Downloading the whisper.cpp model '$model'"
    mkdir -p "$(dirname "$model_file")"
    if ! curl -fsSL -o "$model_file.part" "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-$model.bin" \
      || ! mv "$model_file.part" "$model_file"; then
      rm -f "$model_file.part"
      echo "[entrypoint] Failed to download the model, audio will be sent to the agent as an attachment" >&2
    fi
  fi
fi

exec "$@"
