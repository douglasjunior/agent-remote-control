import { z } from 'zod';

import { codedFieldsShape } from './message-text.js';
import { previewNameSchema } from './preview.js';


/** The longest command a person may send, in characters; the server holds a command to its own, shorter cap. */
const MAX_SENT_COMMAND_LENGTH = 2_000;
/** The most setup steps or services an edit may name. */
export const MAX_SENT_ENTRIES = 16;

const sentCommandSchema = z.string().max(MAX_SENT_COMMAND_LENGTH);

/** The command of a setup step of a project's recorded preview. */
export const previewStepCommandSchema = z.object({ name: previewNameSchema, command: sentCommandSchema });

/** The commands of a service of a project's recorded preview: its own, its cleanup's, its preparation's and its build's. */
export const previewServiceCommandsSchema = z.object({
  name: previewNameSchema,
  command: sentCommandSchema,
  cleanupCommand: sentCommandSchema.nullable(),
  prepareCommand: sentCommandSchema.nullable(),
  buildCommand: sentCommandSchema.nullable(),
});

/**
 * The commands of a project's recorded preview, which a person edits: the setup steps and the services, in their
 * order, by name. Which steps and services there are, and how they depend on each other, stays as the agents recorded it.
 */
export const previewCommandsSchema = z.object({
  setup: z.array(previewStepCommandSchema).max(MAX_SENT_ENTRIES),
  services: z.array(previewServiceCommandsSchema).max(MAX_SENT_ENTRIES),
});
export type PreviewCommands = z.infer<typeof previewCommandsSchema>;

/** The commands of a recorded preview as the server shows them, each service saying whether it shows a page (and so builds). */
export const recordedPreviewCommandsSchema = z.object({
  setup: z.array(previewStepCommandSchema),
  services: z.array(previewServiceCommandsSchema.extend({ web: z.boolean() })),
});
export type RecordedPreviewCommands = z.infer<typeof recordedPreviewCommandsSchema>;

/** A rule an edit breaks: the path of the field in the preview (`services.1.command`), why, and the code to translate. */
export const projectPreviewIssueSchema = z.object({
  path: z.array(z.union([z.string(), z.number()])),
  reason: z.string(),
  ...codedFieldsShape,
});
export type ProjectPreviewIssue = z.infer<typeof projectPreviewIssueSchema>;
