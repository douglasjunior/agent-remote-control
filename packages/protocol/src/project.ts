import { z } from 'zod';


/** The templates a project can start from; each one is a folder under `packages/server/templates`. */
export const PROJECT_TEMPLATE_IDS = ['web-app'] as const;
export const projectTemplateIdSchema = z.enum(PROJECT_TEMPLATE_IDS);
export type ProjectTemplateId = z.infer<typeof projectTemplateIdSchema>;

export const MAX_PROJECT_NAME_LENGTH = 60;
export const projectNameInputSchema = z.string().trim().min(1).max(MAX_PROJECT_NAME_LENGTH);
