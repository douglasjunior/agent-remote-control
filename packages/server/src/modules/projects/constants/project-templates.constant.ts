import type { ProjectTemplateId } from '@agent-remote-control/protocol/project';


export type ProjectTemplate = {
  readonly id: ProjectTemplateId;
  /** The folder under `packages/server/templates`. */
  readonly folder: string;
  readonly setupCommand: string;
  readonly devCommand: string;
};

export const PROJECT_TEMPLATES: Readonly<Record<ProjectTemplateId, ProjectTemplate>> = {
  'web-app': {
    id: 'web-app',
    folder: 'web-app',
    setupCommand: 'pnpm install',
    devCommand: 'pnpm dev -- --host 127.0.0.1 --port {port} --strictPort',
  },
};
