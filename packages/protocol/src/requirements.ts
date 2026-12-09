import { z } from 'zod';

import { codedFieldsShape } from './message-text.js';


export const requirementCheckSchema = z.object({
  ok: z.boolean(),
  /** The version found on the machine, when the server reads one (Node.js, pnpm), which may be there but too old. */
  version: z.string().optional(),
  /** What to do when it is not `ok`, in English, with the `code` and `params` the web app translates it from. */
  hint: z.string().optional(),
  ...codedFieldsShape,
});
export type RequirementCheck = z.infer<typeof requirementCheckSchema>;

/** The installs the server can start for the missing requirements on this machine. */
export const requirementInstallNameSchema = z.enum(['xcode-clt']);
export type RequirementInstallName = z.infer<typeof requirementInstallNameSchema>;

/**
 * The tools of the machine the projects run: `git` (the projects and the task folders), Node.js and pnpm (the projects
 * the templates create). ARC runs without them; what needs one says so.
 */
export const requirementsReportSchema = z.object({
  git: requirementCheckSchema,
  node: requirementCheckSchema,
  pnpm: requirementCheckSchema,
  /** Offered only while it would fix something that is missing. */
  installable: z.array(requirementInstallNameSchema).readonly(),
});
export type RequirementsReport = z.infer<typeof requirementsReportSchema>;
