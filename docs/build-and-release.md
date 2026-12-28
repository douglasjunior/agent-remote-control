# Build and release

A release is a GitHub release with a semver tag (`1.2.3` or `v1.2.3`). Publishing one runs three workflows:

| Workflow | What it does | Secrets |
|---|---|---|
| `publish.yml` | Builds the Docker image on native `amd64` and `arm64` runners and pushes `douglasjunior/agent-remote-control` with the tags `X.Y.Z`, `X.Y`, `X` and `latest` (a pre-release gets its exact tag only) | `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN` (Read & Write) |
| `desktop.yml` | Builds the desktop installers on a native runner of each platform and uploads them, with their `latest*.yml` update feeds, to the release, then submits the Microsoft Store package for certification | Optional signing secrets, see [Desktop app](#desktop-app); optional Partner Center secrets, see [Submitting to the Store](#submitting-to-the-store) |
| `deploy-remote-access.yml` | Calls the CapRover build webhook of each remote access app, which builds the branch set in its Deployment tab (`main`); a pre-release deploys nothing | `CAPROVER_P2P_SERVER_WEBHOOK_URL`, `CAPROVER_COTURN_WEBHOOK_URL`, `CAPROVER_PREVIEW_WEBHOOK_URL` |

The hosted web app refuses hosts of another `PROTOCOL_VERSION`, so the remote access apps follow releases rather than
every push to `main`.

## Releasing

1. Merge the pull requests of the release into `main` and wait for CI (`ci.yml`) to pass there.
2. Publish the release, with the notes in the format of the earlier ones (Highlights, Upgrading, What's Changed):

   ```bash
   gh release create 1.2.3 --target main --title 1.2.3 --notes-file notes.md
   ```

   Once the installers are uploaded, the `Desktop` workflow adds the Download section of
   [`.github/release-downloads.md`](../.github/release-downloads.md) to the notes (the Microsoft Store link and the
   installer of each system) and, when the installers are unsigned, a notice saying so. The notes need no download
   links of their own.

3. Follow the runs with `gh run list --limit 5`. The image is on Docker Hub when `Publish` finishes; each CapRover app
   builds for a few minutes after its webhook answers.

To deploy one remote access app again without a release, run `Deploy remote access` from the Actions tab or:

```bash
gh workflow run deploy-remote-access.yml -f app=preview   # all, p2p-server, coturn or preview
```

## Desktop app

`desktop.yml` runs on every published release (a pre-release too, which installed apps never offer as an update) and from
the Actions tab:

| Runner | Output |
|---|---|
| `macos-15` | macOS arm64 `dmg` and `zip` |
| `macos-15-intel` | macOS x64 `dmg` and `zip` |
| `windows-latest` | Windows x64 NSIS installer |
| `windows-latest` (job `store`) | Windows x64 Microsoft Store package (`appx`), see [Microsoft Store](#microsoft-store) |
| `ubuntu-22.04` | Linux x64 `AppImage`, built on the oldest supported glibc |

Each job runs `fetch-node.mjs`, `stage-resources.mjs`, `smoke-server.mjs` (starts the staged server with the
bundled Node.js and waits for `/health`, so a native module or a dependency that does not load fails the job before
the installer), the desktop build and `electron-builder`, so the native modules and the bundled Node.js match the runner.
When macOS keeps the temporary disk of the `dmg` busy ("Unable to detach device cleanly"), the job packages again, up to
three attempts in all; any other failure ends it at once.
The icons are PNGs committed in `packages/desktop/build/`; after changing `packages/desktop/branding/arc.svg`, run
`node packages/desktop/scripts/build-icons.mjs` and commit them. The release version is the tag without `v`. Linux ships
only the AppImage, which updates itself.

The AppImage is also updatable by AppImageUpdate and the tools built on it (Gear Lever, AppManager). The
`artifactBuildCompleted` hook of `electron-builder.yml` (`scripts/prepare-appimage-updates.mjs`) writes the
[update information](https://docs.appimage.org/packaging-guide/optional/updates.html)
`gh-releases-zsync|<owner>|<repo>|latest|ARC-x86_64.AppImage.zsync` into the `.upd_info` section of the AppImage runtime,
with the owner and repo of the `publish` feed, replaces the block map electron-builder appended to the file (so
`latest-linux.yml` gets the SHA-512, size and block map size of the final file, and the in-app updates keep working),
and runs `zsyncmake` to write `ARC-x86_64.AppImage.zsync` next to it. The Linux job installs `zsync` first and, after
packaging, runs `scripts/verify-appimage.mjs`, which fails the job unless the AppImage prints that update information
(`--appimage-updateinformation`), `latest-linux.yml` matches the file and the `.zsync` header has its length, SHA-1 and
name. The `.zsync` is uploaded to the release with the AppImage. The file name carries no version, since the update
information names the same file in every release. The block map comes from an internal module of electron-builder
(`scripts/lib/electron-builder-blockmap.mjs`); its spec runs it, so an electron-builder update that moves it or changes
its layout fails the tests.

A push to any branch other than `main` that changes the packaging (`electron-builder.yml`, the desktop `package.json`,
`packages/desktop/scripts`, `packaging` or `build`, `.node-version`, the workflow or `.github/actions/desktop-prepare`)
builds every installer, the Store package included, as workflow artifacts and publishes nothing. A change to the app's
code alone is checked by `ci.yml` and builds no installer. The test builds are signed when the secrets exist, so a Mac
opens them after `xattr -dr com.apple.quarantine ARC.app`, but only a published release is notarized. A newer push to
the same branch cancels the run in progress. The steps the jobs share (the bundled Node.js, dependencies, staging, smoke test,
build) are the composite action `.github/actions/desktop-prepare`.

To build installers from any branch without a release, run `Desktop` from the Actions tab (or
`gh workflow run desktop.yml --ref my-branch`). It uploads `arc-<runner>` artifacts and publishes nothing; download one
from the run page to test it. Only the builds of a published release update themselves: the workflow marks them with
`arcRelease` in the app's `package.json`, and any other build (a pull request's, a manual run's, `pnpm package:desktop`)
logs "Updates are off: this build is not a release" and keeps the version it was built with. A test AppImage still
carries the update information of the releases, which the workflow checks, so an external tool such as AppImageUpdate
would offer it the latest release.

### On your machine

```bash
pnpm package:desktop    # Node.js, staging, build and electron-builder for this machine, into packages/desktop/release
```

`fetch-node.mjs` downloads the Node.js of `.node-version` from nodejs.org, checks it against that release's
`SHASUMS256.txt` and keeps only the executable and its license: it runs the server and the ACP bridges, and the projects
and the agents use the Git, Node.js and pnpm of the machine. `stage-resources.mjs` installs the server's production
dependencies with the downloaded Node.js first on the `PATH`, so `better-sqlite3` matches the runtime that loads it, and
removes the platform packages of the agent CLIs that the ACP bridges carry (`claude-agent-sdk-*`, `codex-*`), since the app runs the CLI the person installed. A guard fails the build if one is left, and the staged server's size is printed.
Both fill `packages/desktop/build/resources`, which `electron-builder` copies next to the app. Building the AppImage on
Linux needs `zsyncmake` (`sudo apt-get install zsync`).

An unsigned build on macOS is quarantined when downloaded: remove the flag with `xattr -dr com.apple.quarantine ARC.app`
to open it. Set `CSC_IDENTITY_AUTO_DISCOVERY=false` to skip looking for a certificate in the keychain. On Apple Silicon
the fuses invalidate the signature of the Electron binary, and macOS kills an app left without a valid one at launch
(`Code Signature Invalid`). To run a build made on that Mac, sign it ad hoc first:
`codesign --force --deep --sign - packages/desktop/release/mac-arm64/ARC.app`.

### Signing

Without these secrets the installers are unsigned and the Download section of the release notes says so. macOS
refuses to open an unsigned app that was downloaded, so signing is required to release there.

| Secret | Purpose |
|---|---|
| `CSC_LINK`, `CSC_KEY_PASSWORD` | macOS Developer ID Application certificate: the base64 of the `.p12` and its password |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | Notarization: the Apple ID of the developer account, an app-specific password of it and the Team ID |
| `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` | Windows code signing certificate |

`electron-builder.yml` holds no signing values: electron-builder reads these variables, and the workflow passes the
secrets to its "Package" step only. On a published release with `CSC_LINK` set, the macOS builds run with
`-c.mac.forceCodeSigning=true`, so a missing or broken identity fails the job instead of shipping an app that macOS
calls damaged. `speech-tools.yml` signs and notarizes `whisper-cli` and `ffmpeg` with the same five secrets.

The app is signed with the hardened runtime and `packaging/entitlements.mac.plist` (JIT, unsigned executable memory
and no library validation, which the bundled Node.js and the server's native modules need, and audio input, without
which macOS gives the app a silent microphone and never asks), then notarized and stapled. The text of the microphone
question is `NSMicrophoneUsageDescription`, translated in `packaging/mac-locales`.
The `dmg` itself is not signed: Gatekeeper checks the app inside it.

#### Getting the credentials

The certificate is a **Developer ID Application**: it signs an app distributed outside the Mac App Store. The other
kinds do not fit: Developer ID Installer signs `.pkg` installers, which ARC does not make; Apple Distribution and Mac
Installer Distribution are for the Mac App Store only; an ad hoc signature (`-`) has no Team ID, so Gatekeeper refuses
the downloaded app and updates fail.

A certificate is two halves: a private key, made on your Mac and never sent anywhere, and the certificate Apple signs
for that key. The `.p12` joins them, and only the `.p12` is secret.

Done once, on the Mac that keeps the private key, with an Apple Developer Program membership:

1. **Certificate request (CSR).** Open Keychain Access (on macOS 15 and later it lives in
   `/System/Library/CoreServices/Applications/Keychain Access.app`), then Keychain Access › Certificate Assistant ›
   Request a Certificate From a Certificate Authority. Fill in your email and a common name for the key (for example
   `ARC Developer ID`), leave the CA email empty and choose **Saved to disk**. You get
   `CertificateSigningRequest.certSigningRequest`, and the private key stays in the login keychain of this Mac. The CSR
   is public.
2. **Certificate.** At developer.apple.com/account/resources/certificates/list: **+** › **Developer ID Application** ›
   profile type **G2 Sub-CA (Xcode 11.4.1 or later)** › upload the CSR › Download. Only the Account Holder of the
   membership can create it. The `developerID_application.cer` is public too: it signs only together with the private key
   of step 1. If the portal says the account reached its certificate limit, do not revoke a Developer ID that signed
   apps people use.
3. **Install.** On the Mac of step 1, install the **Developer ID - G2** intermediate from
   apple.com/certificateauthority (without it `codesign` does not see the identity), then open the `.cer` into the login
   keychain. `security find-identity -v -p codesigning` lists `Developer ID Application: <name> (<Team ID>)`; the Team ID
   is the value between the parentheses.
4. **Export.** In Keychain Access › login › My Certificates, select the certificate (its private key is under it),
   then File › Export Items… as a `.p12` with a password. Keep the file and the password in a password manager, never in
   git: without the private key only a new certificate helps. `openssl x509 -inform der -in developerID_application.cer
   -noout -dates` shows its validity.
5. **App-specific password.** At account.apple.com › Sign-In and Security › App-Specific Passwords, with two-factor
   authentication on the Apple ID of the membership, create one named for notarization. Apple shows it once: to replace
   it, create a new one, update the secret, then revoke the old one.
6. **Secrets.**

   ```bash
   base64 -i DeveloperID.p12 | gh secret set CSC_LINK
   gh secret set CSC_KEY_PASSWORD           # the .p12 password
   gh secret set APPLE_ID                   # the Apple ID of the membership
   gh secret set APPLE_APP_SPECIFIC_PASSWORD
   gh secret set APPLE_TEAM_ID
   ```

The certificate lasts five years. Renew it by repeating steps 1 to 4 and replacing `CSC_LINK` and `CSC_KEY_PASSWORD`;
never revoke the old one, since revoking stops the installed apps it signed from opening.

**Checking a build.** `codesign -dv --verbose=2 ARC.app` shows the Team ID and `runtime` among the flags;
`spctl --assess -vv --type execute ARC.app` answers `accepted` with `source=Notarized Developer ID`; `xcrun stapler
validate ARC.app` confirms the stapled ticket. A rejected notarization prints a submission id, and
`xcrun notarytool log <id> --apple-id … --password … --team-id …` shows why.

**On your Mac.** With the identity in the login keychain, `pnpm package:desktop` signs with it; export `APPLE_ID`,
`APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` in the terminal to notarize too, and the log shows
`notarization successful` in place of `skipped macOS notarization`. Apple refuses to notarize an app without the hardened
runtime, which is why `electron-builder.yml` keeps it on.

### Microsoft Store

The Store package is an MSIX (`.appx`) of the same app, built apart from the NSIS installer that GitHub Releases ships:
`appx` is not in `win.target`, and the `store` job of `desktop.yml` runs
`electron-builder --win appx --x64`, which works on Windows only (it uses the Windows SDK's `makeappx`). It uploads the
workflow artifact `arc-microsoft-store`, which the `store-submission` job submits to the Store on a release (see
[Submitting to the Store](#submitting-to-the-store)).

**Identity.** The `appx` section of `electron-builder.yml` holds the product identity of Partner Center (public values,
under Product management › Product identity): `identityName` `DouglasNassif.AgentRemoteControl`, `publisher`
`CN=9D5DF781-5AEA-4A83-82B8-8E478A742303`, `publisherDisplayName` `Douglas Nassif`, the reserved name `Agent Remote
Control` as `displayName`, and Store ID `9NQPBTZB29N2` (https://apps.microsoft.com/detail/9NQPBTZB29N2). The Store
refuses a package whose identity differs from these. `applicationId` is `AgentRemoteControl` and the languages are the neutral `en`, `pt` and
`es`, so each Store listing covers its language in every country.

**What electron-builder 26 does.** The manifest `Version` is the version of the release as `<major>.<minor>.<patch>.0`:
the Store reserves the last number, and `setBuildNumber` stays off, so `1.2.3` and `1.2.3-beta.1` both become `1.2.3.0`.
The Store takes a version once, so every submission needs a higher one: each release that is not a pre-release is
submitted with its own version, so releases in semver order give increasing Store versions. A pre-release is not
submitted, since `1.2.3-beta.1` would take `1.2.3.0` from the final `1.2.3`, and neither is a patch of an older line
released after a newer version (`1.2.4` after `1.3.0`), which the Store refuses as lower. The `runFullTrust` capability is
always added, which a desktop app that runs as a normal process needs (`EntryPoint="Windows.FullTrustApplication"`).
The tiles come from `packages/desktop/build/appx/` (`StoreLogo`, `Square44x44Logo`, `Square150x150Logo` and
`Wide310x150Logo` at five scales, and the app list icon at five target sizes), written by `build-icons.mjs` from
`branding/arc.svg` and committed; `makepri` turns them into `resources.pri`.

**Signing.** The Store signs the package, so it is built unsigned and the `store` job passes no `WIN_CSC_*` variable. Do
not upload a package signed with another certificate.

**Behavior of the Store install.** The Store installs the updates, so `process.windowsStore` selects
`MicrosoftStoreAppUpdateAdapter`: the app reads the public Store catalog at launch, every 4 hours and on resume, and when
the Store lists a version above the running one the window and the tray offer "Update in the Microsoft Store", which
opens the app's Store page (the Store can take a while to update the app by itself). "Start at login" is shown unavailable: inside an MSIX
package `app.setLoginItemSettings` has no effect, and the appx `StartupTask` extension (`addAutoLaunchExtension`) needs
a WinRT call of the app to turn it on.

#### Testing the package on Windows

Neither way is for the Store upload.

- **Unpacked layout.** Turn on Developer Mode (Settings › System › For developers). Build the package as the `store` job
  does (or take its artifact), unpack it with `makeappx unpack /p ARC-<version>-x64.appx /d unpacked` (from the Windows
  SDK) and register the manifest: `Add-AppxPackage -Register unpacked\AppxManifest.xml`. Remove it with
  `Get-AppxPackage DouglasNassif.AgentRemoteControl | Remove-AppxPackage`.
- **Self-signed certificate.** `electron-builder create-self-signed-cert -p 9D5DF781-5AEA-4A83-82B8-8E478A742303` writes a
  `.pfx` whose subject matches the publisher (the value without `CN=`). Set `WIN_CSC_LINK` to its path and
  `WIN_CSC_KEY_PASSWORD`, build, import the certificate into Trusted People, and double-click the `.appx`.

Because MSIX runs the app in a container, writes under `%AppData%` and some registry paths are virtualized to a private
copy. Check that the agent CLIs the app starts (Claude Code, Codex and the others) still find their logins and
configuration, and that the projects folder the person picks is read and written normally.

#### Submitting to the Store

On a published release that is not a pre-release, the `store-submission` job of `desktop.yml` runs after `store` and
`publish`, so the Store gets a version only once the GitHub release carries its installers. It zips the `.appx` of the
`arc-microsoft-store` artifact and signs in to Microsoft Entra with [`azure/login`](https://github.com/Azure/login) as
the Entra application, through its federated credential that trusts the job's GitHub OIDC token (the job's
`id-token: write` permission), so the application has no key to keep or renew. `az account get-access-token --resource
https://manage.devcenter.microsoft.com` gives the token of the submission API, masked in the log, to
`packages/desktop/scripts/submit-to-store.mjs` (logic in `scripts/lib/store-submission.mjs`), which calls the
[Microsoft Store submission API](https://learn.microsoft.com/windows/uwp/monetize/create-and-manage-submissions-using-windows-store-services):

1. Reads the app (`9NQPBTZB29N2`) and deletes its pending submission, if there is one: the API allows one at a time.
2. [Creates a submission](https://learn.microsoft.com/windows/uwp/monetize/manage-app-submissions), a copy of the last
   published one, so the listings, pricing, properties and certification notes carry over unchanged.
3. Marks the packages of the copy `PendingDelete`, adds the new `.appx` as `PendingUpload`, sets `targetPublishMode` to
   `Immediate` and updates the submission.
4. Uploads the ZIP to the Azure Blob Storage URL of the submission, commits it and polls its status while it is
   `CommitStarted`, up to 30 minutes. `CommitFailed` (or another failed status) fails the job with the errors Partner
   Center reports; otherwise the log ends with the submission id and its status, usually `PreProcessing`.

The submission then goes through certification as one made in Partner Center does, and is published as soon as it
passes, whatever publish mode the copied submission had: a release reaches the Store with no one opening Partner Center.
Follow it under the product's submissions there. The job deletes a pending submission the API created. The API cannot
delete one created or edited in Partner Center, and changing a setting of the product there opens such a draft: the job
then fails, saying to delete that draft in Partner Center and run the job again (`gh run rerun <run id> --failed`).

The first submission of the product was made by hand in Partner Center, which the API requires (it cannot create the
first one or fill the age ratings). To change the listing, change it in Partner Center after a release's submission
is published; the next submission copies it.

The job runs in the `microsoft-store` environment, which the federated credential names; GitHub creates the
environment on the first run, and its settings can require an approval before each submission (a deployment branch
or tag rule there must allow the release tags). Without the two
secrets the job skips the submission and says so in a notice and in the run's summary, so a fork or a repository
without them still releases; with only one of them set it fails.

#### Setting up the submission

Once, with a Microsoft Entra tenant associated with the Partner Center account (**Account settings › Tenants**,
**Associate Microsoft Entra ID with your Partner Center account**, or create a tenant there;
[guide](https://learn.microsoft.com/windows/apps/publish/partner-center/associate-existing-azure-ad-tenant-with-partner-center-account)):

1. In the [Microsoft Entra admin center](https://entra.microsoft.com), under **App registrations**, register an
   application (single tenant, no redirect URI) and copy its **Directory (tenant) ID** and **Application (client) ID**.
2. Under the application's **Certificates & secrets › Federated credentials**, add a credential for the scenario
   **GitHub Actions deploying Azure resources**: this repository's owner and name with their numeric ids, entity type
   **Environment**, environment `microsoft-store`, audience `api://AzureADTokenExchange`. The subject it computes,
   `repo:<owner>@<owner id>/<repository>@<repository id>:environment:microsoft-store`, is the `sub` GitHub signs for
   this repository, which uses immutable ids in its OIDC subject
   (`gh api repos/<owner>/<repository>/actions/oidc/customization/sub` shows the prefix).
3. In [Partner Center](https://partner.microsoft.com/dashboard), signed in with a Manager account that is also a
   Global administrator of the tenant, under **Account settings › User management ›
   Microsoft Entra applications**, choose **Add Microsoft Entra application**, select the application and give it the
   **Manager** role
   ([guide](https://learn.microsoft.com/windows/apps/publish/partner-center/manage-azure-ad-applications-in-partner-center)).
   With a lower role the API answers 403.
4. Add the repository secrets (Settings › Secrets and variables › Actions, or `gh secret set <name>`):

   | Secret | Value |
   |---|---|
   | `PARTNER_CENTER_TENANT_ID` | Directory (tenant) ID |
   | `PARTNER_CENTER_CLIENT_ID` | Application (client) ID |

To submit a release again, re-run the failed `Submit the package to the Microsoft Store` job of its `Desktop` run. A
pre-release later marked as a release is never submitted: the workflow runs on `published` only, and its run keeps the
pre-release flag. Publish a new release for the Store instead.

### Publishing

Each build job of `desktop.yml` packages with `--publish never` and keeps its files as a workflow artifact. On a
published release whose tag is `<major>.<minor>.<patch>` (optionally prefixed with `v` and suffixed with
`-<pre-release>`), the `publish` job joins the `latest-mac.yml` of the two Mac builds into one that lists both
architectures (`scripts/merge-mac-feeds.mjs`) and uploads every installer, blockmap and feed to the release.

## Store listing

The Microsoft Store product is `9NQPBTZB29N2` (publisher "Douglas Nassif"). The listing texts live in `packages/desktop/store/texts/microsoft-store/`, one file per language (`en.txt`, `pt.txt`, `es.txt`) with one block per Partner Center field, headed by the field name, its limit and the characters used. Lines starting with `#` are notes and are not pasted. `en.txt` also holds the certification notes, the `runFullTrust` justification and the answers chosen in Pricing and availability, Properties and Age ratings. The privacy policy is [PRIVACY.md](../PRIVACY.md).

| Field | Limit and rule |
|---|---|
| Description | 10000 |
| What's new | 1500; empty on the first submission |
| Product features | up to 20 items of 200 characters |
| Short title | 50 |
| Voice title | 255 |
| Short description | 270 recommended |
| Search terms | up to 7 terms of 40 characters, at most 21 words in total |
| Copyright and trademark info | 200 |
| Additional license terms | 10000 |
| Notes for certification | 6000 |
| Restricted capability `runFullTrust` | 500, in *Submission options* > *Restricted capabilities* |

Images are a separate step:

- **Screenshots:** PNG from 1366 x 768 to 3840 x 2160, up to 30.
- **Store logos:** poster 9:16 (720 x 1080 or 1440 x 2160), box art 1:1 (1080 x 1080 or 2160 x 2160) and tile icons of 300 x 300, 150 x 150 and 71 x 71.
- **Hero art** 16:9 (1920 x 1080 or 3840 x 2160) must not contain the product title.

### Generating the images

`pnpm --filter @agent-remote-control/desktop store:images [en pt es]` writes `packages/desktop/store/images/<en|pt|es>/`, which Git ignores. Only the generator in `packages/desktop/store/generator/` is committed. It needs Google Chrome installed and builds `packages/web` when `packages/web/dist` is missing.

The generator serves the built web app against a fake server (`fake-server.mjs`) that answers the WebSocket with fictitious fixtures (`fixtures.mjs`: a small todo app project, no real data or tokens). Playwright drives the real interface into each scene with the browser language of the listing (`capture.mjs`), and `compose.mjs` frames each capture with a headline on the brand background. Edit the headlines and demo texts in `fixtures.mjs`.

| Partner Center field | Files in `<language>/` |
|---|---|
| Screenshots (3840 x 2160) | `screenshots/01-chat.png` to `06-agents.png`, in this order |
| Poster art 9:16 | `logos/poster-1440x2160.png` |
| Box art 1:1 | `logos/box-art-2160x2160.png` |
| Tile icons | `logos/tile-300x300.png`, `tile-150x150.png`, `tile-71x71.png` |
| Hero art 16:9 | `logos/hero-art-3840x2160.png` (no product title) |

### Filling the listing with a browser automation tool

The listings are at <https://partner.microsoft.com/dashboard/products/9NQPBTZB29N2/listings>.

1. The person signs in to Partner Center in that browser. The agent never types credentials or two-factor codes.
2. Take a screenshot after each step to catch dialogs and validation messages.
3. Long texts go in through an injected script that sets the field value with the native value setter of the element and dispatches `input` and `change`. Then check the character counter and that the Save button is enabled.
4. Product features start with one field; each click on "Add more" adds the next one.
5. The search terms field is a component with a shadow DOM: type each term, confirm it with Enter and check that the 7 tags appear.
6. Upload images one at a time, each to the button of its field, and wait for the upload to finish before the next one; injecting several files at once loses some of them.
7. The agent only clicks Save. Submitting the listing for certification is the person's decision.

## CapRover apps

The server at `https://captain.arc.douglasjunior.work` (root domain `arc.douglasjunior.work`) runs three apps, all built
from `git@github.com:douglasjunior/agent-remote-control.git` on `main` with a deploy key:

| App | Captain Definition Path | Container port | HTTPS | Environment |
|---|---|---|---|---|
| `arc-p2p-server` | `./captain-definition-p2p-server` | `3100` | Forced, WebSocket support on | `P2P_TURN_SECRET`, `P2P_TURN_URLS`, `P2P_TRUSTED_PROXY_HOPS`, `P2P_PREVIEW_ORIGIN=https://arc-preview.arc.douglasjunior.work` |
| `coturn` | `./captain-definition-coturn` | `80` (ports published in host mode) | Off | `TURN_SECRET`, `TURN_REALM`, `TURN_EXTERNAL_IP` |
| `arc-preview` | `./captain-definition-preview` | `8080` | Forced | None (`PREVIEW_FRAME_ANCESTORS` keeps the image default) |

Operators who enable private handshake reporting set `P2P_DASHBOARD_ENABLED=true` and `P2P_DASHBOARD_URL` on the
signaling server. See [p2p-server configuration](remote-access.md#p2p-server).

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
`speech-tools-<version>`, with one archive per platform (`speech-tools-<os>-<arch>.tar.gz`, `.zip` on Windows) and
`speech-tools-manifest.json`. The Windows and Linux archives use the GPU of any vendor through Vulkan, and the Mac ones
Metal and Core ML on Apple Silicon; every archive falls back to the CPU. The versions are pinned in
`scripts/speech-tools/versions.env`.

To bump a version:

1. Change `WHISPER_CPP_TAG` with its `WHISPER_CPP_COMMIT` (`git ls-remote https://github.com/ggml-org/whisper.cpp
   refs/tags/<tag>^{}`), or `FFMPEG_VERSION` with its `FFMPEG_SHA256` (of `ffmpeg-<version>.tar.xz`, checked against
   its signature on ffmpeg.org), in `scripts/speech-tools/versions.env`, and raise `SPEECH_TOOLS_VERSION`: the builds stop
   while a pin is empty or does not match, and an existing `speech-tools-<version>` release is never replaced.
2. Merge into `main`. The workflow runs on a change to that file or to `scripts/speech-tools/`, and can also be started
   from the Actions tab (`gh workflow run speech-tools.yml`). Started on another branch
   (`gh workflow run speech-tools.yml --ref <branch>`), it builds the archives as workflow artifacts and publishes
   nothing.
3. Download `speech-tools-manifest.json` from the new release and copy each archive's `url`, `sha256` and `size` into the
   speech downloads constant in `packages/server/src/modules/speech-to-text/constants/`.

macOS signing and notarization run only when the secrets of [Signing](#signing) exist: `CSC_LINK`, `CSC_KEY_PASSWORD`,
`APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`.
