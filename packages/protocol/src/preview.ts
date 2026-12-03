import { z } from 'zod';


export const MAX_DEV_COMMAND_LENGTH = 500;
export const devCommandInputSchema = z.string().trim().min(1).max(MAX_DEV_COMMAND_LENGTH);

export const previewStatusSchema = z.enum(['stopped', 'starting', 'running', 'failed']);
export type PreviewStatus = z.infer<typeof previewStatusSchema>;
