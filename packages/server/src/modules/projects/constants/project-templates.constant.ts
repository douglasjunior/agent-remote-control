import type { ProjectTemplateId } from '@agent-remote-control/protocol/project';

import type { ProjectPreview } from '../models/project-preview.model.js';


export type ProjectTemplate = {
  readonly id: ProjectTemplateId;
  /** The folder under `packages/server/templates`. */
  readonly folder: string;
  /** How a project made from the template runs its previews, recorded when it is created. */
  readonly preview: ProjectPreview;
  /** Short summary of what the template provides, returned to agents that create a project from it. */
  readonly description: string;
};

export const PROJECT_TEMPLATES: Readonly<Record<ProjectTemplateId, ProjectTemplate>> = {
  'web-app': {
    id: 'web-app',
    folder: 'web-app',
    preview: {
      setup: [{ name: 'install', command: 'pnpm install --frozen-lockfile', directory: null }],
      services: [
        {
          name: 'web',
          command: 'pnpm dev -- --host 127.0.0.1 --port {port} --strictPort',
          directory: null,
          web: true,
          dependsOn: [],
          cleanupCommand: null,
          prepareCommand: null,
          buildCommand: 'pnpm build',
          outputDir: 'dist',
        },
      ],
    },
    description: 'Working Vite, React 19, TypeScript, React Router, Tailwind CSS, shadcn/ui and Vitest app skeleton with React Grab in development (pnpm dev, pnpm build, pnpm test); its preview (an install step and the "web" service) is recorded.',
  },
};
