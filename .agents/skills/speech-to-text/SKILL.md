---
name: speech-to-text
description: >
  Speech recognition of voice messages and its setup: the speech-to-text module (ISpeechToTextPort with WhisperCppAdapter
  and NoopSpeechToTextAdapter, ISpeechSetupPort, InstallSpeechToolsUseCase, the downloads constant with the checksums,
  the Hugging Face x-linked-etag rule, the tools archive layout, binary resolution), install-speech.ts and the Docker
  entrypoint, the speech.* protocol and the web microphone dialog and Settings › Speech. Use when working with
  whisper-cli, ffmpeg, the speech model, speech.status, the microphone install dialog or STT_* settings.
---

# Speech to text

> **Maintaining this skill**
>
> Update this document whenever the parts, the downloads constant, the checksum rule, the resolution order, the setup
> states, the speech commands or events, or the web flow change.

Voice messages are transcribed with whisper.cpp (`whisper-cli`) after ffmpeg converts the audio to 16 kHz mono WAV.
Everything is installed by the server itself, from any device and over any connection, the first time someone uses the
microphone. The design lives in the "Speech to text" section of `docs/ROADMAP.md`.

## Server (`packages/server/src/modules/speech-to-text/`)

- **Parts.** `tools` (`whisper-cli` and `ffmpeg`, one archive per `<os>-<arch>`), `model` (`ggml-<STT_MODEL>.bin` in
  `DATA_DIR/models`) and, only on `darwin-arm64`, `encoder` (`ggml-<STT_MODEL>-encoder.mlmodelc` beside the model).
  `SpeechPartsService.missing()` lists the parts that lack, each with its download size and `available`.
- **`ISpeechSetupPort`.** `state()` is synchronous: `ready`, `disabled` (`STT_PROVIDER=none`), `missing` (`parts` and
  the `bytes` of those available), `installing` (`part` and the `progress` of the whole setup, 0 to 1) or `failed`
  (`reason`, in plain words, kept until the next install, removal or change of a model or executable setting).
  `install()` never rejects, `cancel()` keeps the `.part` files, `remove()` deletes `DATA_DIR/speech`, the model and
  its encoder (never a file given by `STT_MODEL_PATH`), and `onChange` fires on every progress step and setting change.
  `SpeechSetupService` implements it over the two use cases.
- **`isEnabled()`** of `WhisperCppAdapter` is true only while the state is `ready`; callers then keep the audio as an
  attachment.
- **Binary resolution** (`SpeechPartsService.whisperBin()` and `ffmpegBin()`): `STT_WHISPER_BIN` / `STT_FFMPEG_BIN` when
  set (empty by default; the Docker image sets them), then `DATA_DIR/speech/bin`, then the `PATH`.
- **A platform with no entry in `SPEECH_TOOLS`** has no downloadable tools part: the part is reported `available: false`
  ("not offered for this system yet") and the setup installs the others. Binaries from the settings or the `PATH`
  still make the tools part present.

### Downloads constant

`constants/speech-downloads.constant.ts` holds `SPEECH_TOOLS_VERSION`, `SPEECH_TOOLS` (by `<os>-<arch>`: `url`,
`sha256`, `size`), `SPEECH_MODELS` (`base`, `small`, `medium`, `large-v3-turbo`, with approximate sizes) and the model
URLs `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-<name>.bin` (and `-encoder.mlmodelc.zip`).

- **Never write a checksum that was not computed from the published file.** `SPEECH_TOOLS` stays empty until the
  `speech-tools.yml` release of that version exists; its spec checks that every entry has a real SHA-256 and the
  release URL.
- **Archive layout** (the contract of `speech-tools.yml`): `speech-tools-<os>-<arch>.tar.gz` (`.zip` on Windows) with
  a `bin/` folder holding `whisper-cli`, `ffmpeg` (`.exe` on Windows) and the libraries they load
  (`scripts/speech-tools/package.sh`). The setup unpacks it into a temporary folder and renames its `bin/` to
  `DATA_DIR/speech/bin`.
- **Model and encoder checksums** are not held in the constant. Hugging Face sends the SHA-256 of an LFS file in the
  `x-linked-etag` header of the `resolve` URL (a `HEAD` without following the redirect, quotes stripped).
  `HttpSpeechDownloaderAdapter.checksumOf` reads it and the file is checked against it before it is renamed into place;
  a response without a 64-hex value refuses the download.

### Install run

`InstallSpeechToolsUseCase.execute()` is one shared run: a second caller gets the same promise, whichever device
started it, and `cancel()` aborts its `AbortController`. For each available part, in order tools, model, encoder:

1. Checks free space with `fs.statfs` (the archives count twice, plus a margin).
2. Downloads to `<file>.part` with `Range` resume (`ISpeechDownloaderPort`, Node `fetch`, so the proxy of the
   environment applies where Node honors it), then compares `sha256` with the expected one; a mismatch deletes the part.
3. Archives are unpacked by `tar -xf` (`IProcessRunnerPort`; gzip and zip alike) into a temporary folder renamed into
   place. On Windows `SpeechToolsLockService` stops with a plain message while `whisper-cli.exe` runs (`tasklist`).
4. Failures become a `SpeechSetupError` message (no disk space, no connection, a file that did not match, files that
   could not be unpacked); anything else is logged and reported generically.

`src/install-speech.ts` runs it in a Nest application context, as `install-agents.ts` does, and the Docker entrypoint
calls `node /app/packages/server/dist/install-speech.js` when `STT_PROVIDER` is `whisper-cpp`. The image sets
`STT_WHISPER_BIN` and `STT_FFMPEG_BIN`, so only the model downloads.

## Protocol and web channel

- Event `speech.status` `{ setup, model, models: [{ name, bytes, recommended }] }`: sent after `auth.ok` and to every
  connection on each change (`WebSpeechService`).
- Commands `speech.install { model? }` (a model not offered is refused with an `error`; another model is saved as
  `STT_MODEL` first), `speech.cancel` and `speech.remove`.

## Web (`packages/web/src/components/speech/`)

- `ConnectionProvider` keeps the last `speech.status` as `speech`; `useSpeech()` sends the commands.
- `useSpeechGate` (prompt input) sends the microphone button to `SpeechInstallDialog` while the state needs a setup
  (`missing` with something to download, `installing`, `failed`); otherwise it records at once. When the state becomes
  `ready` with the dialog open, the dialog closes and recording starts. "Not now" records anyway. A closed dialog leaves
  a `SpeechRing` on the button while installing.
- Settings › Speech (`SpeechSettingsPanel`): state, Install, Remove, Cancel and the model select, whose choice sends
  `speech.install { model }`. `STT_MODEL` is hidden from the generic fields of the section.

## Not built yet

GPU backends (Vulkan, CUDA, Metal detection and `STT_DEVICE`) need the binaries of `speech-tools.yml`.
