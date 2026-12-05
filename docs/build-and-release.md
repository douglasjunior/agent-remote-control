# Build and release

A release is a GitHub release with a semver tag (`1.2.3` or `v1.2.3`). Publishing one runs two workflows:

| Workflow | What it does | Secrets |
|---|---|---|
| `publish.yml` | Builds the Docker image on native `amd64` and `arm64` runners and pushes `douglasjunior/agent-remote-control` with the tags `X.Y.Z`, `X.Y`, `X` and `latest` (a pre-release gets its exact tag only) | `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN` (Read & Write) |
| `deploy-remote-access.yml` | Calls the CapRover build webhook of each remote access app, which builds the branch set in its Deployment tab (`main`); a pre-release deploys nothing | `CAPROVER_P2P_SERVER_WEBHOOK_URL`, `CAPROVER_COTURN_WEBHOOK_URL`, `CAPROVER_PREVIEW_WEBHOOK_URL` |

The hosted web app refuses hosts of another `PROTOCOL_VERSION`, so the remote access apps follow releases rather than
every push to `main`.

## Releasing

1. Merge the pull requests of the release into `main` and wait for CI (`ci.yml`) to pass there.
2. Publish the release, with the notes in the format of the earlier ones (Highlights, Upgrading, What's Changed):

   ```bash
   gh release create 1.2.3 --target main --title 1.2.3 --notes-file notes.md
   ```

3. Follow the runs with `gh run list --limit 5`. The image is on Docker Hub when `Publish` finishes; each CapRover app
   builds for a few minutes after its webhook answers.

To deploy one remote access app again without a release, run `Deploy remote access` from the Actions tab or:

```bash
gh workflow run deploy-remote-access.yml -f app=preview   # all, p2p-server, coturn or preview
```

## CapRover apps

The server at `https://captain.arc.douglasjunior.work` (root domain `arc.douglasjunior.work`) runs three apps, all built
from `git@github.com:douglasjunior/agent-remote-control.git` on `main` with a deploy key:

| App | Captain Definition Path | Container port | HTTPS | Environment |
|---|---|---|---|---|
| `arc-p2p-server` | `./captain-definition-p2p-server` | `3100` | Forced, WebSocket support on | `P2P_TURN_SECRET`, `P2P_TURN_URLS`, `P2P_TRUSTED_PROXY_HOPS`, `P2P_PREVIEW_ORIGIN=https://arc-preview.arc.douglasjunior.work` |
| `coturn` | `./captain-definition-coturn` | `80` (ports published in host mode) | Off | `TURN_SECRET`, `TURN_REALM`, `TURN_EXTERNAL_IP` |
| `arc-preview` | `./captain-definition-preview` | `8080` | Forced | None (`PREVIEW_FRAME_ANCESTORS` keeps the image default) |

What each variable means is in [remote-access.md](remote-access.md).

### Changing the apps from the command line

The CapRover CLI calls the same API as its dashboard. Log in once on the machine, interactively, so the password stays
out of the shell history; the CLI keeps a session token under the name given:

```bash
npx caprover login            # URL https://captain.arc.douglasjunior.work, name arc
npx caprover list
```

`caprover api` then calls any route. Pass `-d` (use `'{}'` for none) so it never prompts, and `-o` to write the answer
to a file:

```bash
api() { npx caprover api -n arc -m "$1" -t "$2" -d "$3" -o "$4"; }

api GET  /user/apps/appDefinitions '{}' apps.json                     # every app with its settings and envVars
api POST /user/apps/appDefinitions/register '{"appName":"arc-preview","hasPersistentData":false}' out.json
api POST /user/apps/appDefinitions/enablebasedomainssl '{"appName":"arc-preview"}' out.json
api POST /user/apps/appDefinitions/update "$(cat definition.json)" out.json
```

`update` replaces the whole definition: start from the app's entry in `apps.json`, change what you need (for example
`envVars`, `containerHttpPort`, `captainDefinitionRelativeFilePath`, `forceSsl`) and send every field back, including
`appPushWebhook.repoInfo`, or the app loses its repository and deploy key. `apps.json` holds the deploy key and the
webhook tokens: delete it when done.

The build webhook of an app is
`https://captain.arc.douglasjunior.work/api/v2/user/apps/webhooks/triggerbuild?namespace=captain&token=<appPushWebhook.pushWebhookToken>`;
store it in the matching GitHub secret without printing it:

```bash
jq -rj '.appDefinitions[] | select(.appName=="arc-preview") | "https://captain.arc.douglasjunior.work/api/v2/user/apps/webhooks/triggerbuild?namespace=captain&token=" + .appPushWebhook.pushWebhookToken' apps.json \
  | gh secret set CAPROVER_PREVIEW_WEBHOOK_URL
```

GitHub secrets are write-only: the workflows read them, `gh` and the web page never show them again.

## Speech tools

`speech-tools.yml` builds `whisper-cli` and a minimal LGPL `ffmpeg` and publishes them as the release
`speech-tools-<version>`, with one archive per platform (`speech-tools-<os>-<arch>.tar.gz`, `.zip` on Windows), the CUDA
archives (`speech-tools-cuda-<os>-x64`) and `speech-tools-manifest.json`. The versions are pinned in
`scripts/speech-tools/versions.env`.

To bump a version:

1. Change `WHISPER_CPP_TAG` or `FFMPEG_VERSION` in `scripts/speech-tools/versions.env`, and raise
   `SPEECH_TOOLS_VERSION`: a release is never rebuilt under the same tag.
2. Merge into `main`. The workflow runs on a change to that file or to `scripts/speech-tools/`, and can also be started
   from the Actions tab (`gh workflow run speech-tools.yml`).
3. Download `speech-tools-manifest.json` from the new release and copy each archive's `url`, `sha256` and `size` into the
   speech downloads constant in `packages/server/src/modules/speech-to-text/constants/`.

macOS signing and notarization run only when the secrets `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`,
`APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` exist.
