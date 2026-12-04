import { z } from 'zod';


export const MAX_DEV_COMMAND_LENGTH = 500;
export const devCommandInputSchema = z.string().trim().min(1).max(MAX_DEV_COMMAND_LENGTH);

export const previewStatusSchema = z.enum(['stopped', 'starting', 'running', 'failed']);
export type PreviewStatus = z.infer<typeof previewStatusSchema>;

export const MAX_OUTPUT_DIR_LENGTH = 200;
/** A folder inside the project, relative to it, where a build writes the files the preview serves. */
export const outputDirInputSchema = z.string().trim().min(1).max(MAX_OUTPUT_DIR_LENGTH)
  .refine(path => !path.startsWith('/') && !path.split(/[\\/]/).includes('..'), 'The output folder must be inside the project');

/** A subfolder inside the project, relative to it, where the project's commands run. */
export const workingDirInputSchema = z.string().trim().min(1).max(MAX_OUTPUT_DIR_LENGTH)
  .refine(path => !path.startsWith('/') && !path.split(/[\\/]/).includes('..'), 'The working folder must be inside the project');

export const previewPhaseSchema = z.enum(['setup', 'start', 'build']);
export type PreviewPhase = z.infer<typeof previewPhaseSchema>;

/**
 * `dev` runs the dev server and shows it; `bundled` runs the build of the project and serves its output, which is what
 * a remote device loads.
 */
export const previewModeSchema = z.enum(['dev', 'bundled']);
export type PreviewMode = z.infer<typeof previewModeSchema>;

/** A task folder of a conversation, which the server resolves itself: a client never names a path. */
/** A hostname as a browser writes it in a URL: a name, an IPv4 address or a bracketed IPv6 address, with no port. */
export const previewHostSchema = z.string().max(253).regex(/^(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\])$/);

export const previewTaskSchema = z.object({ conversationId: z.string().min(1), taskId: z.string().min(1) });
export type PreviewTask = z.infer<typeof previewTaskSchema>;

/** A preview target: either a project folder or a task folder within it. */
export const previewTargetSchema = z.object({ project: z.string().min(1), task: previewTaskSchema.optional() });
export type PreviewTargetRef = z.infer<typeof previewTargetSchema>;
