import { START_TIMEOUT_MS, STEP_TIMEOUT_MS } from '../../preview/constants/preview-limits.constant.js';
import { MAX_PREVIEW_SERVICES, MAX_SETUP_STEPS } from '../../projects/utils/project-preview.util.js';
import { SKILL_NAMES } from '../constants/skill-names.constant.js';
import type { AgentSkillDefinition } from '../models/agent-skill-definition.model.js';


const TAG_EXAMPLE = `<project_set_preview project="shop">
  <setup name="install" command="pnpm install"/>
  <service name="db" command="docker compose up db" ready_port="5432"/>
  <service name="api" directory="apps/api" command="pnpm dev --port {port}" depends_on="db" prepare_command="pnpm db:migrate"/>
  <service name="store" directory="apps/store" command="pnpm dev --host 127.0.0.1 --port {port} --strictPort" web="true" depends_on="api" build_command="pnpm build" output_dir="dist"/>
  <service name="admin" directory="apps/admin" command="pnpm dev --host 127.0.0.1 --port {port} --strictPort" web="true" depends_on="api"/>
</project_set_preview>`;

const TOOL_EXAMPLE = `{
"project": "shop",
"setup": [{"name": "install", "command": "pnpm install"}],
"services": [
{"name": "db", "command": "docker compose up db", "ready_port": 5432},
{"name": "api", "directory": "apps/api", "command": "pnpm dev --port {port}", "depends_on": ["db"], "prepare_command": "pnpm db:migrate"},
{"name": "store", "directory": "apps/store", "command": "pnpm dev --host 127.0.0.1 --port {port} --strictPort", "web": true, "depends_on": ["api"], "build_command": "pnpm build", "output_dir": "dist"},
{"name": "admin", "directory": "apps/admin", "command": "pnpm dev --host 127.0.0.1 --port {port} --strictPort", "web": true, "depends_on": ["api"]}
]
}`;

export const PROJECT_PREVIEW_SKILL: AgentSkillDefinition = {
  name: SKILL_NAMES.projectPreview,
  description: 'Recording how a project runs its previews - finding every app, backend and backing service of the repository (monorepo workspaces, compose files), the shell the commands run in, the setup steps, the services with their ports, dependencies, preparations (migrations, seeds) and builds, and the project_set_preview grammar. Read before recording, changing or planning a project\'s preview, or the scripts it runs.',
  roles: ['CEO', 'GIT_OPS', 'TECH_LEAD', 'DEVELOPER', 'IT_SUPPORT'],
  buildContent: ({ agentInterface }) => `# Project Preview

A project's preview is its setup steps and its services. Recording it replaces what was recorded, and the running previews of the project stop, to start again with it when opened.

## Find What the Repository Runs
- Read the README, AGENTS.md, the root manifest and lockfile, the workspace file (\`pnpm-workspace.yaml\`, the \`workspaces\` of \`package.json\`, \`turbo.json\`, \`nx.json\`), the manifest of each app or package, and the compose files.
- Record every app a person can open in a browser as a web service: each front of a monorepo, an admin and a storefront alike. Record the backends they call and the backing services (databases, queues, caches) as services without a page.
- Use the project's own scripts and lockfile; never guess a package manager.

## How Commands Run
Every command (a setup step, a service, its preparation, its build) is a command line. On macOS and Linux it gets the variables the user's login shell exports, and when that shell is zsh or bash, the line runs in it with the functions and aliases its startup files define, a version manager among them (\`nvm use && pnpm install\` reads \`.nvmrc\`); with another shell it runs in \`/bin/sh\`, and a function of the user's startup files is not there. On Windows it runs in \`cmd.exe\` with the user's \`PATH\`. Choose the version a project pins (\`.nvmrc\`, \`.node-version\`, \`.python-version\`, \`packageManager\`) in the command that needs it, with the manager the user has; a version the log says is not installed is installed by a setup step of that manager (\`nvm install\`) placed before the steps that need it.

## One Entry per Step and Process
Record each part of the start of a project as its own entry, never one script that runs several: the preview then knows when each part is ready, gives each its port and log, says which one failed, and ends them together.
- Run once, before anything starts (installs, code generation): a setup step.
- A process that stays up (a database, an API, a dev server): a service, in the foreground; a compose file starts each backing service as its own service (\`docker compose up db\`), never with \`-d\`.
- Needs a service running and ends (migrations, seeds, codegen from a running schema): the \`prepare_command\` of the service that needs it, which then depends on that service.

## Setup Steps
At most ${MAX_SETUP_STEPS}, run in order, each to its end, before any service starts: installing dependencies, generating code from the files of the repository. A step runs again when a manifest or lockfile of its folder changes. One install at the root of a workspace serves every package; give a step a \`directory\` only when that folder installs on its own.

## Services
At most ${MAX_PREVIEW_SERVICES}. Each runs in the foreground while the preview lives; a command that starts something in the background and exits is a failure.
- \`name\`: lower case letters, digits and dashes.
- \`command\`: \`{port}\` is the port it must listen on, on \`127.0.0.1\`; pass it the way the tool takes it (\`--port {port}\`, \`PORT={port}\`, a dev server's \`--strictPort\`). \`{port:<name>}\` is the port of a service it depends on, also in the \`ARC_PORT_<NAME>\` variable (\`ARC_PORT_API\` for \`api\`).
- \`directory\`: the folder inside the project it runs in; the project folder when left out.
- \`web\`: it shows a page, so it is a preview the user opens; its command takes \`{port}\`.
- \`depends_on\`: the services that must be ready before it starts. Opening a preview starts it with what it depends on; a service two previews depend on runs once.
- \`ready_port\`: a service whose command takes no \`{port}\` (a database of a compose file, \`docker compose up db\` without \`-d\`) is ready once this fixed port listens.
- \`prepare_command\`: runs to its end in a dev preview, on every start, once the services it depends on are ready and before \`command\`, with at most ${STEP_TIMEOUT_MS / 60_000} minutes; it takes \`{port:<name>}\` but no \`{port}\`. A command that runs it before the service in one line (\`migrate && dev\`) gives the migrations the ${START_TIMEOUT_MS / 1_000} seconds the service has to listen.
- \`build_command\` and \`output_dir\`: a web service's production build and where it writes its files, relative to its \`directory\`, for the bundled preview.

A front reaches its backend through its own dev server: point its proxy at \`{port:api}\` (a variable its config reads, such as \`VITE_API_PORT={port:api}\`) rather than at a fixed port, so a task folder's preview reaches its own backend.

## Grammar
${agentInterface === 'tools'
  ? `Call \`project_set_preview\` with the whole preview:\n\n\`\`\`json\n${TOOL_EXAMPLE}\n\`\`\``
  : `Write the whole preview in one request; \`depends_on\` is a comma-separated list:\n\n\`\`\`xml\n${TAG_EXAMPLE}\n\`\`\``}

A request that does not hold together is refused with every reason. \`preview_show\` names the web service to show (\`service\`; the first one when left out), and a service that fails answers with the end of its output: fix what it says (the code, or a command by recording the preview again) and call \`preview_show\` again, which starts what failed again.`,
};
