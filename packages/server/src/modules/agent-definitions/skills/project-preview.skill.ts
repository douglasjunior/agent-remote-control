import { SHOW_PREVIEW_TIMEOUT_MS, SHOW_PREVIEW_TOOL_TIMEOUT_MS, START_TIMEOUT_MS, STEP_TIMEOUT_MS } from '../../preview/constants/preview-limits.constant.js';
import { MAX_PREVIEW_SERVICES, MAX_SETUP_STEPS } from '../../projects/utils/project-preview.util.js';
import { SKILL_NAMES } from '../constants/skill-names.constant.js';
import type { AgentSkillDefinition } from '../models/agent-skill-definition.model.js';


type ExampleEntry = Readonly<Record<string, string | boolean | readonly string[]>>;

/** One monorepo preview, written as the tag on the tags interface and as the tool input on the tools one. */
const EXAMPLE = {
  project: 'shop',
  revision: '3f2a9c1e0b7d4a65',
  setup: [{ name: 'install', command: 'pnpm install --frozen-lockfile' }],
  services: [
    { name: 'db', command: 'docker compose -p $ARC_PREVIEW_NAME run --rm --no-deps --name $ARC_PREVIEW_NAME-db -p 127.0.0.1:{port}:5432 db', cleanup_command: 'docker rm -f $ARC_PREVIEW_NAME-db' },
    { name: 'api', directory: 'apps/api', command: 'DATABASE_PORT={port:db} pnpm dev --port {port}', depends_on: ['db'], prepare_command: 'DATABASE_PORT={port:db} pnpm db:migrate' },
    { name: 'store', directory: 'apps/store', command: 'pnpm dev --host 127.0.0.1 --port {port} --strictPort', web: true, depends_on: ['api'], build_command: 'pnpm build', output_dir: 'dist' },
    { name: 'admin', directory: 'apps/admin', command: 'pnpm dev --host 127.0.0.1 --port {port} --strictPort', web: true, depends_on: ['api'] },
  ],
} as const satisfies { project: string; revision: string; setup: readonly ExampleEntry[]; services: readonly ExampleEntry[] };

function tagOf(name: string, entry: ExampleEntry): string {
  const attributes = Object.entries(entry).map(([key, value]) => `${key}="${Array.isArray(value) ? value.join(',') : String(value)}"`);
  return `  <${name} ${attributes.join(' ')}/>`;
}

const TAG_EXAMPLE = [
  `<project_set_preview project="${EXAMPLE.project}" revision="${EXAMPLE.revision}">`,
  ...EXAMPLE.setup.map(step => tagOf('setup', step)),
  ...EXAMPLE.services.map(service => tagOf('service', service)),
  '</project_set_preview>',
].join('\n');

const TOOL_EXAMPLE = [
  '{',
  `"project": "${EXAMPLE.project}",`,
  `"revision": "${EXAMPLE.revision}",`,
  `"setup": [${EXAMPLE.setup.map(step => JSON.stringify(step)).join(',')}],`,
  '"services": [',
  EXAMPLE.services.map(service => JSON.stringify(service)).join(',\n'),
  ']',
  '}',
].join('\n');

export const PROJECT_PREVIEW_SKILL: AgentSkillDefinition = {
  name: SKILL_NAMES.projectPreview,
  description: 'Recording how a project runs its previews - checking the project can run as one without changing it, finding every app, backend and backing service of the repository (monorepo workspaces, compose files), the shell the commands run in, the setup steps, the services with their ports, dependencies, cleanups of what a crashed run left, preparations (migrations, seeds) and builds, the credentials of a service as variables (adding their keys, never their values), and the project_set_preview grammar. Read before recording, changing or planning a project\'s preview, or the scripts it runs.',
  roles: ['TECH_LEAD'],
  buildContent: ({ agentInterface }) => `# Project Preview

A project's preview is its setup steps and its services. Recording it replaces what was recorded, and the running previews of the project stop, to start again with it when opened.

The user may edit its commands from the preview panel, so a preview is recorded from what \`project_get_preview\` reads: the request that records it unchanged, with its \`revision\`. Change only what must change and keep the revision; a recording answers the new one, which the next recording uses. A preview recorded or edited after that read records nothing and answers what it holds now, to start again from; a project with no preview recorded is recorded without a revision.

The preview belongs to ARC, not to the project: what a run needs (ports, addresses, a name) travels in the recorded commands, and the credentials of a service are variables ARC keeps for it. Making a preview run changes no file the project versions.

## Check the Project Can Run as a Preview
Before recording, check that the project as it is meets each of these:
1. Every process that listens takes the port it is given, from a flag or a variable on its command line, on \`127.0.0.1\`, and fails when that port is taken rather than moving to another (a Vite dev server's \`--strictPort\`).
2. Every container listens on a host port the command chooses: a port the compose file reads from a variable (\`\${DB_PORT:-5432}:5432\`), or one published by the command (\`docker compose run --rm --no-deps -p 127.0.0.1:{port}:5432 db\`, \`docker run -p 127.0.0.1:{port}:5432\`). A fixed \`container_name\` or a \`network_mode: host\` cannot run twice on one machine.
3. Every service can be told the address of the services it depends on from its command line.
4. Every front reaches its backend through its own dev server (a proxy whose target a variable sets) or at a relative address: a browser on a phone or over remote access reaches the web services alone.
5. What the project needs to start exists or comes from a template of the project, into a file it ignores (\`git check-ignore .env\`).
6. Every command runs on its own, in the foreground, asking nothing.

When one is not met, record nothing that works around it. Report which one in your answer, with the smallest change to the project that meets it, written as any developer of the project would accept it, with no mention of ARC or the preview: a port the compose file reads from a variable, a \`PORT\` the server reads, a dev server proxy whose target a variable sets. Such a change is a task of the board once the user agrees to it. A change that would not belong in the project's README for every developer is a workaround: opening CORS to any origin, a second environment file or a variable that chooses one, a versioned file of made-up credentials, an exception in \`.gitignore\`, a variable named after ARC.

## Values of One Run
- A preview command sets no environment variable unless the app needs it and cannot get it from its own configuration or from what ARC sets. The usual exception is a dependency's port the app reads under its own name (\`DB_PORT={port:mysql} pnpm dev\`; \`set "DB_PORT={port:mysql}" && pnpm dev\` in \`cmd.exe\`), a variable already set winning over what dotenv, Vite, Next.js and compose read from \`.env\`. Port markers (\`{port}\`, \`{port:<name>}\`) stay in commands. App defaults stay in the app's own configuration.
- An install uses the lockfile as it is, in the mode of its manager that never rewrites it (\`npm ci\`, \`pnpm install --frozen-lockfile\`, \`yarn install --frozen-lockfile\`, \`bun install --frozen-lockfile\`, \`uv sync --locked\`, \`poetry install\`, \`BUNDLE_FROZEN=true bundle install\`). A lockfile that does not match the manifests fails the step: updating it is a change of the project, or of the task whose folder it is.
- A missing \`.env\` that the project ignores is a setup step that copies the project's template, only when the file is missing: \`[ -f .env ] || cp .env.example .env\` (\`if not exist .env copy .env.example .env\` in \`cmd.exe\`), which keeps the app's defaults in the app's own configuration.
- \`ARC_PREVIEW_NAME\` is set in every command: a name of the folder the preview runs in, the same on every run and different for each task folder, made of lower case letters, digits and dashes. Name with it whatever a tool keeps by name, so a task folder's preview keeps its own: a compose project (\`docker compose -p $ARC_PREVIEW_NAME\`, \`%ARC_PREVIEW_NAME%\` in \`cmd.exe\`), a container, a database (with underscores for the dashes where its name must be an identifier).

## Find What the Repository Runs
- Read the README, AGENTS.md, the root manifest and lockfile, the workspace file (\`pnpm-workspace.yaml\`, the \`workspaces\` of \`package.json\`, \`turbo.json\`, \`nx.json\`), the manifest of each app or package, and the compose files.
- Record every app a person can open in a browser as a web service: each front of a monorepo, an admin and a storefront alike. Record the backends they call and the backing services (databases, queues, caches) as services without a page.
- Use the project's own scripts and lockfile; never guess a package manager.

## How Commands Run
Every command (a setup step, a service, its preparation, its build) is a command line. On macOS and Linux it gets the variables the user's login shell exports, and when that shell is zsh or bash, the line runs in it with the functions and aliases its startup files define, a version manager among them (\`nvm use && pnpm install --frozen-lockfile\` reads \`.nvmrc\`); with another shell it runs in \`/bin/sh\`, and a function of the user's startup files is not there. On Windows it runs in \`cmd.exe\` with the user's \`PATH\`. Choose the version a project pins (\`.nvmrc\`, \`.node-version\`, \`.python-version\`, \`packageManager\`) in the command that needs it, with the manager the user has; a version the log says is not installed is installed by a setup step of that manager (\`nvm install\`) placed before the steps that need it.

## One Entry per Step and Process
Record each part of the start of a project as its own entry, never one script that runs several: the preview then knows when each part is ready, gives each its port and log, says which one failed, and ends them together.
- Run once, before anything starts (installs, code generation): a setup step.
- A process that stays up (a database, an API, a dev server): a service, in the foreground; a compose file starts each backing service as its own service, on the port of the service (\`docker compose -p $ARC_PREVIEW_NAME run --rm --no-deps -p 127.0.0.1:{port}:5432 db\`), never with \`-d\`.
- Needs a service running and ends (migrations, seeds, codegen from a running schema): the \`prepare_command\` of the service that needs it, which then depends on that service.

## Setup Steps
At most ${MAX_SETUP_STEPS}, run in order, each to its end, before any service starts: installing dependencies, generating code from the files of the repository. When a manifest or lockfile of its folder changed since the steps ran (a pull, a merge), showing the preview again runs them again while its services keep running; install what you add yourself, as you work. One install at the root of a workspace serves every package; give a step a \`directory\` only when that folder installs on its own.

## Services
At most ${MAX_PREVIEW_SERVICES}. Each runs in the foreground while the preview lives; a command that starts something in the background and exits is a failure.
- \`name\`: lower case letters, digits and dashes.
- \`command\`: \`{port}\` is the port it must listen on, on \`127.0.0.1\`; keep \`{port}\` where its tool takes it (\`--port {port}\`, or \`PORT={port}\` when the app reads only \`PORT\`, a dev server's \`--strictPort\`), which is what gives the service a port and sets \`PORT\`; a \`HOST=\` assignment is redundant. A service that listens, a database included, takes \`{port}\`: it is ready once that port answers, and a service without one is ready once it starts. \`{port:<name>}\` is the port of a service it depends on, also in the \`ARC_PORT_<NAME>\` variable (\`ARC_PORT_API\` for \`api\`).
- \`directory\`: the folder inside the project it runs in; the project folder when left out.
- \`web\`: it shows a page, so it is a preview the user opens; its command takes \`{port}\`.
- \`depends_on\`: the services that must be ready before it starts. Opening a preview starts it with what it depends on; a service two previews depend on runs once.
- \`cleanup_command\`: runs to its end in a dev preview before every start, before the services it depends on are awaited, with at most ${STEP_TIMEOUT_MS / 60_000} minutes and no port: it clears what a run that ended without its own cleanup left, such as the container of a crashed run that still holds a port or a data folder. A service whose process outlives a killed command (a container started with \`docker compose run\`, a daemon) has one. \`docker compose run\` names its container at random, so give it a name of the run (\`--name $ARC_PREVIEW_NAME-db\`) and remove that name (\`docker rm -f $ARC_PREVIEW_NAME-db\`), which succeeds when there is nothing to remove; \`docker compose rm\` and \`down\` leave such a container running. A cleanup clears only its own service's leftovers: it runs again when that service alone is retried, while the services it depends on keep running, so a cleanup that stops them (\`docker compose down\`) breaks the services that need them.
- \`prepare_command\`: runs to its end in a dev preview, on every start, once the services it depends on are ready and before \`command\`, with at most ${STEP_TIMEOUT_MS / 60_000} minutes; it takes \`{port:<name>}\` but no \`{port}\`. A file it generates from variables is one the project ignores (\`git check-ignore\`), never versioned. A database container answers on its port before it accepts connections, so a preparation against a fresh one waits until it does (the tool's own retry, a \`pg_isready\` loop). A command that runs it before the service in one line (\`migrate && dev\`) gives the migrations the ${START_TIMEOUT_MS / 1_000} seconds the service has to listen.
- \`build_command\` and \`output_dir\`: a web service's production build and where it writes its files, relative to its \`directory\`, for the bundled preview.

A front reaches its backend through its own dev server: point its proxy at \`{port:api}\` (a variable its config reads, such as \`VITE_API_PORT={port:api}\`) rather than at a fixed port, so a task folder's preview reaches its own backend.

## Variables
Credentials of homologation or stage environments (reCAPTCHA, Firebase, Stripe test keys and the like) are variables of the service that reads them: ARC stores their values, passes them to every process of that service and masks them in every output. You never see a value.
- Add the keys the service reads with ${agentInterface === 'tools' ? '`project_add_variables` (`project`, `service`, `keys`)' : '`<project_add_variables project="shop" service="api" keys="RECAPTCHA_SECRET,FIREBASE_KEY"/>`'}, on the service that reads them. A key that exists changes nothing. Read which keys each service has, and whether each has a value, with ${agentInterface === 'tools' ? '`project_get_variables` (`project`)' : '`<project_get_variables project="shop"/>`'}.
- When keys wait for values, name them in your answer by service and key, for the person to fill in Preview → Variables, and end your turn: the form is theirs. A key without a value is not passed, so the preview runs with that integration off or with the app's own default.
- Add the key of every credential a service reads, even when the project's ignored \`.env\` holds a value for it: the person fills it in Preview → Variables, and the form's value wins over the \`.env\`.
- Never ask for a credential value in the chat, and never put one in a file you write or a command you record. A preparation that writes variables to a file writes only a file the project ignores.

## Grammar
${agentInterface === 'tools'
  ? `Call \`project_set_preview\` with the whole preview:\n\n\`\`\`json\n${TOOL_EXAMPLE}\n\`\`\``
  : `Write the whole preview in one request; \`depends_on\` is a comma-separated list:\n\n\`\`\`xml\n${TAG_EXAMPLE}\n\`\`\``}

A request that does not hold together is refused with every reason. \`preview_show\` takes \`project\` or \`task\`, one of them, and an optional \`service\`: left out, it shows the preview the user chose last (the first web service when they never chose one) and leaves their choice as it is; named, it shows that web service and makes it the user's choice, as when showing the one that failed, and a service that fails answers with the end of its output. Fix the recorded preview (a command, a setup step, a dependency) and show it again with \`preview_show\`, which starts what failed again. A preview still starting after ${(agentInterface === 'tools' ? SHOW_PREVIEW_TOOL_TIMEOUT_MS : SHOW_PREVIEW_TIMEOUT_MS) / 1_000} seconds answers with what it is doing (the setup step that runs, or the service and its phase); show it again to keep waiting, rather than reading its processes, ports or logs from the shell. A cause in the project's files, or a requirement above the project does not meet, goes to the user with the change it needs.

Setup steps and services run only through the preview. To learn why one fails, read the output \`preview_show\` answers with; never run a step or a service yourself, which leaves processes, containers and files the preview does not know of.

## What the User Sees
A \`preview_show\` that answers the preview is running and shown is what the user sees beside the chat. Never ask the user to open, check or reload the preview or ARC, or to describe their screen, and never hand them a \`127.0.0.1\` address, which works only on the machine ARC runs on. A fault of ARC you suspect, such as a preview shown that the user says they cannot see, goes in your answer with what you observed.`,
};
