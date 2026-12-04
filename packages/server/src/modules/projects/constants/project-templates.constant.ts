import type { ProjectTemplateId } from '@agent-remote-control/protocol/project';


export type ProjectTemplate = {
  readonly id: ProjectTemplateId;
  /** The folder under `packages/server/templates`. */
  readonly folder: string;
  readonly setupCommand: string;
  readonly devCommand: string;
  readonly buildCommand: string;
  /** Where the build writes what the bundled preview serves, relative to the project folder. */
  readonly outputDir: string;
  /** Short summary of what the template provides, returned to agents that create a project from it. */
  readonly description: string;
};

export const PROJECT_TEMPLATES: Readonly<Record<ProjectTemplateId, ProjectTemplate>> = {
  'web-app': {
    id: 'web-app',
    folder: 'web-app',
    setupCommand: 'pnpm install',
    devCommand: 'pnpm dev -- --host 127.0.0.1 --port {port} --strictPort',
    buildCommand: 'pnpm build',
    outputDir: 'dist',
    description: 'Working Vite, React 19, TypeScript, React Router, Tailwind CSS, shadcn/ui and Vitest app skeleton with React Grab in development (pnpm dev, pnpm build, pnpm test); setup, dev and build commands are recorded.',
  },
};
