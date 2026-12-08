---
name: speech-to-text
description: >
  Speech recognition of voice messages and its setup: the speech-to-text module (ISpeechToTextPort with WhisperCppAdapter
  and NoopSpeechToTextAdapter, ISpeechSetupPort, InstallSpeechToolsUseCase, the downloads constant with the checksums,
  the pinned model checksums, the tools archive layout, binary resolution, the warm-up transcription, the
  device whisper.cpp runs on, the CUDA backend and STT_DEVICE), install-speech.ts and the Docker entrypoint, the
  speech.* protocol and the web microphone dialog and Settings › Speech. Use when working with whisper-cli, ffmpeg, the
  speech model, speech.status, the GPU or CPU choice, the microphone install dialog or STT_* settings.
---

# Speech to text

> **Maintaining this skill**
>
> Update this document whenever the parts, the downloads constant, the checksum rule, the resolution order, the setup
> states, the warm-up, the device records, the speech commands or events, or the web flow change.

Voice messages are transcribed with whisper.cpp (`whisper-cli`) after ffmpeg converts the audio to 16 kHz mono WAV.
Everything is installed by the server itself, from any device and over any connection, the first time someone uses the
microphone.

## Server (`packages/server/src/modules/speech-to-text/`)

- **Parts.** `tools` (`whisper-cli` and `ffmpeg`, one archive per `<os>-<arch>`), `model` (`ggml-<STT_MODEL>.bin` in
  `DATA_DIR/models`) and, only on `darwin-arm64`, `encoder` (`ggml-<STT_MODEL>-encoder.mlmodelc` beside the model).
  `SpeechPartsService.missing(model?)` lists the parts that lack for a model (`STT_MODEL` by default), each with its
  download size and `available`. `cuda`, the NVIDIA GPU backend, is a fourth part that is never "missing": it installs
  only when `speech.install` asks for it.
- **`ISpeechSetupPort`.** `state()` is synchronous: `ready`, `disabled` (`STT_PROVIDER=none`), `missing` (`parts` and
  the `bytes` of those available), `installing` (`part`, a part or `warmup`, and the `progress` of the whole setup, 0
  to 1) or `failed` (`reason`, in plain words, kept until the next install, removal or change of a model, executable or
  `STT_DEVICE` setting). A failure that happened while a part was missing is ignored once no part is missing; one from
  the warm-up stays, because the files are there and recognition still does not run.
  `install({ cuda? })` never rejects, `cancel()` keeps the `.part` files, `remove()` deletes `DATA_DIR/speech`, the model and its encoder with their
  `.part` and `.part.etag` files (never a file given by `STT_MODEL_PATH`), and `onChange` fires on every progress step, device change
  and setting change. `SpeechSetupService` implements it over the use cases and `SpeechInstallRunService`.
- **Finding the device without a setup.** `onModuleInit` loads the device records in the background (a read that fails is logged, listeners are told once it ends) and does not hold the server's listen. On start (when nothing is missing and the driver changed or no device is
  known) and on a change of `STT_DEVICE`, `SpeechSetupService` runs the warm-up in the background, with no progress
  step, so voice messages are transcribed meanwhile. A `SpeechSetupError` from it becomes a `failed` state.
- **`isEnabled()`** of `WhisperCppAdapter` is true only while the state is `ready`. Otherwise
  `TranscribeAudioAttachmentsUseCase` keeps each audio as an attachment and warns the user that speech recognition is
  not ready (no agent hears audio), as it does when nothing was heard or the transcription failed.
- **Binary resolution** (`SpeechPartsService.whisperBin()` and `ffmpegBin()`): `STT_WHISPER_BIN` / `STT_FFMPEG_BIN` when
  set (empty by default; the Docker image sets them), then `DATA_DIR/speech/bin`, then the `PATH`.
- **Device and GPU records** (`SpeechDeviceService`, `DATA_DIR/speech/device.json` through `ILockedFilesPort`): the
  device of the last warm-up, the NVIDIA GPU found and the GPU recorded as unusable. The driver is identified by
  `nvidia-smi` (every GPU's name and memory, and the driver version; the call has a 10 s timeout combined with the run's signal) plus the operating system release; another fingerprint clears the unusable
  GPU (`prepare()`, called first by each warm-up). `cpuOnly()` is true for `STT_DEVICE=cpu` and, in `auto`, while a GPU
  is recorded unusable; `whisper-cli` then gets `-ng`. `cuda()` is `installed` when `bin/` holds the backend file
  (`ggml-cuda.dll`, `libggml-cuda.so`), `offered` when an NVIDIA GPU is known, an archive is published and `bin/` exists,
  `unavailable` otherwise. Replacing the tools archive swaps `bin/` as a whole, which removes the CUDA files, so `cuda()`
  offers the backend again (the warm-up that ends that run records the CPU meanwhile).
- **A platform with no entry in `SPEECH_TOOLS`** has no downloadable tools part: the part is reported `available: false`
  ("not offered for this system yet") and so are the model and encoder (`available: false`, 0 bytes): the model would download and still not
  run, so nothing downloads and the install run reports "not offered for this system yet". Binaries from the settings or the `PATH` make the tools part present.

### Downloads constant

`constants/speech-downloads.constant.ts` holds `SPEECH_TOOLS_VERSION`, `SPEECH_TOOLS` and `SPEECH_CUDA_TOOLS` (by
`<os>-<arch>`: `url`, `sha256`, `size`), `SPEECH_MODELS` (`base`, `small`, `medium`, `large-v3-turbo`, each with the exact size and
SHA-256 of the model and of its Core ML encoder), the model URLs `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-<name>.bin` (and
`-encoder.mlmodelc.zip`) and `recommendedModel(key, device)`: `large-v3-turbo` on Apple Silicon and on a Vulkan or CUDA
GPU with at least 4 GB, `small` otherwise. GPU memory is not in whisper.cpp's output: it comes from `nvidia-smi`, matched
to the device the run used by name (a CUDA device with no name match takes the `nvidia-smi` entry of the same index).
An AMD or Intel Vulkan device has unknown memory, so it keeps the recommendation `small`; the user can still choose
a larger model.

- **Never write a checksum that was not computed from the published file.** `SPEECH_TOOLS` and `SPEECH_CUDA_TOOLS`
  stay empty until the `speech-tools.yml` release of that version exists; the spec checks that every entry has a real
  SHA-256 and the release URL (`speech-tools-<os>-<arch>` or `speech-tools-cuda-<os>-x64`).
- **Archive layout** (the contract of `speech-tools.yml`): `speech-tools-<os>-<arch>.tar.gz` (`.zip` on Windows) with
  a `bin/` folder holding `whisper-cli`, `ffmpeg` (`.exe` on Windows) and the libraries they load
  (`scripts/speech-tools/package.sh`). The setup unpacks it into a temporary folder and renames its `bin/` to
  `DATA_DIR/speech/bin`. The CUDA archive has the same layout and its `bin/` files are moved beside those of the tools.
- **Model and encoder checksums are pinned** in `SPEECH_MODELS` (`sha256`, `bytes`, `encoderSha256`, `encoderBytes`),
  taken from the `lfs.oid` and `size` of `https://huggingface.co/api/models/ggerganov/whisper.cpp/tree/main`, so the
  download is trusted for no more than the bytes it must match. Adding a model means adding its four values from that
  listing.

### Install run

`SpeechInstallRunService` owns the one run of the process: `start(work)` runs `work(signal, report)` once no exclusive
task runs, and a second caller gets the same promise, whichever device started it; `cancel()` aborts its
`AbortController`; `progress()` and `onChange` give the step and the progress of the whole setup (rounded to hundredths)
that `report` sets. `InstallSpeechToolsUseCase.execute({ cuda? })` starts the run through it. It snapshots `STT_MODEL`
when a pass starts and runs another pass when the setting changed meanwhile. Each part has its installer
(`SpeechPartInstaller` in `models/speech-install.model.ts`: `downloadPath(model)`, `directory()`, `unpacks` and
`install(model, signal, onFraction)`): `SpeechToolsInstallService`, `SpeechModelInstallService`,
`SpeechEncoderInstallService` and `SpeechCudaInstallService`, over `SpeechDownloadService` (the verified download) and
`SpeechArchiveService` (the downloads of the tools and CUDA archives to `DATA_DIR/speech/downloads`, the unpack and the
swap of any archive). For each available part, in order tools, model, encoder, cuda:

1. `SpeechDiskSpaceService.ensureRoom` checks free space with `fs.statfs` on each volume the files go to
   (`DATA_DIR/speech` and `DATA_DIR/models`, grouped by `ISpeechFilesPort.volumeOf`): what is still to download, minus
   the bytes already in the `.part` file, plus the same again for archives, plus a margin.
2. Downloads to `<file>.part` with `Range` and `If-Range` resume (`ISpeechDownloaderPort`, Node `fetch`, so the proxy of
   the environment applies where Node honors it). The `etag` of the first answer is kept in `<file>.part.etag`; a part
   with no strong etag starts over. Every address, redirects included, must be `https`, the headers must arrive within 30
   s and the body must not stall for 30 s, both combined with the cancel signal. Then it compares `sha256` (cancellable)
   with the expected one; a mismatch deletes the part.
3. Archives are listed first (`tar -tf`; an absolute, drive-letter or `..` entry rejects the archive), then unpacked by
   `tar -xf` (`IProcessRunnerPort`; gzip and zip alike; `%SystemRoot%\System32\tar.exe` on Windows) into a temporary
   folder. `bin/` and the encoder replace what is installed by renaming the old one aside and restoring it if the swap
   fails. On Windows `SpeechToolsLockService` stops with a plain message while `whisper-cli.exe` or `ffmpeg.exe` runs
   (`tasklist`); it is checked again right before the swap or the move, after the unpack. The CUDA backend file is
   set aside and moved last, after the rest of the archive, because `cuda()` reports `installed` by its presence.
4. Failures become a `SpeechSetupError` message (no disk space, no connection, a file that did not match, files that
   could not be unpacked); anything else is logged and reported generically.
5. A run that installed something, or finds no device known (`SpeechDeviceService.needsWarmUp()`), ends with the warm-up
   as step `warmup` (`WarmUpSpeechUseCase`): `whisper-cli` transcribes a second of silence (no `-np`, so its log shows
   the device), which loads the model and compiles a Core ML encoder, and the device is read from the output. The
   progress step reads "Preparing speech recognition for this Mac" on `darwin`. Real output of whisper.cpp on a Mac is
   the fixture `testing/whisper-output.fixture.ts`. A run that fails on the GPU is run again with `-ng` and that GPU is
   recorded unusable until a driver change; with `STT_DEVICE=gpu` there is no second try and the failure shows (also
   when no GPU is found). `WhisperCppAdapter` retries a failed transcription on the CPU in `auto` mode but blames the GPU
   (`markGpuUnusable`, which also records the CPU as the device) only when the failed run's output names a backend
   error (Metal, Vulkan, CUDA or ggml backend failure lines) or when two CPU-rescued failures follow each other with no
   successful GPU run between; a timeout is never retried or blamed.

`RemoveSpeechToolsUseCase` runs inside `SpeechInstallRunService.exclusively(task)`, which cancels the run, waits for it
and holds back any run requested meanwhile until the task ends.

The Mac build needs `WHISPER_COREML_ALLOW_FALLBACK=ON` (set in `scripts/speech-tools/build-whisper.sh`): whisper.cpp
otherwise refuses to start when the model has no Core ML encoder instead of running on Metal alone.

`src/install-speech.ts` runs it in a Nest application context, as `install-agents.ts` does, and the Docker entrypoint
calls `node /app/packages/server/dist/install-speech.js` when `STT_PROVIDER` is `whisper-cpp`. The image sets
`STT_WHISPER_BIN` and `STT_FFMPEG_BIN`, so only the model downloads.

## Protocol and web channel

- Event `speech.status` `{ setup, model, models: [{ name, bytes, recommended }], device, unusableGpu, cuda, platform }`:
  sent after `auth.ok` and to every connection on each change (`WebSpeechService`). `device` is `cpu`, `vulkan`
  (`name`), `cuda` (`name`), `metal` or `coreml` once a warm-up has run, else `null`; `recommended` follows the device;
  `cuda` is `{ state: 'unavailable' | 'offered' | 'installed', bytes }`; `platform` is `process.platform`.
- Commands `speech.install { model?, cuda? }` (a model not offered is refused with an `error`; another model is saved as
  `STT_MODEL` first; `cuda` also installs the NVIDIA GPU backend when offered), `speech.cancel` and `speech.remove`.
- `STT_DEVICE` (`auto`, `gpu`, `cpu`; live) is a regular setting of group `speech`.

## Web (`packages/web-app/src/components/speech/`)

- `ConnectionProvider` keeps the last `speech.status` as `speech`; `useSpeech()` sends the commands.
- `useSpeechGate` (prompt input) records only while the state is `ready`, since a voice message that is not
  transcribed reaches no agent as speech. Otherwise the microphone button opens `SpeechInstallDialog`: the install offer
  (`missing` with something to download), the progress (`installing`), the failure with "Try again" (`failed`), or, while
  there is nothing to install (`disabled`, or `missing` with nothing to download, `unavailable()`), why and "Open
  Settings" (Settings › Speech). When the state becomes `ready` with the dialog open, the dialog closes and recording
  starts. "Not now" and "Close" close it without recording. The button is unavailable until the first `speech.status`. A
  closed dialog leaves a `SpeechRing` on the button while installing.
- Settings › Speech (`SpeechSettingsPanel`): while no part is available it says speech recognition is not offered for this system yet and how to provide the tools (`brew install whisper-cpp ffmpeg` on `darwin`, else install `whisper-cli` and `ffmpeg`, or set `STT_WHISPER_BIN` and `STT_FFMPEG_BIN`) and offers no Install; the microphone then opens the dialog that says so. State, "Runs on <device>", the GPU given up on, Install, Remove, Cancel,
  "Use the NVIDIA GPU (download about 600 MB)" while `cuda.state` is `offered` (sends `speech.install { cuda: true }`)
  and the model select (hidden while no part is available, since nothing downloads), whose choice sends `speech.install { model }`. `STT_MODEL` is hidden from the generic fields of
  the section. `stepLabel(step, platform)` words the progress ("Preparing speech recognition for this Mac" for the
  `warmup` step on `darwin`).
