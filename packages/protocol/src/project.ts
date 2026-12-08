/** The templates a project can start from; each one is a folder under `packages/server/templates`. */
export const PROJECT_TEMPLATE_IDS = ['web-app'] as const;
export type ProjectTemplateId = (typeof PROJECT_TEMPLATE_IDS)[number];
