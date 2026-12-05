import { z } from 'zod';


export const requirementCheckSchema = z.object({
  ok: z.boolean(),
  /** What to do when it is not `ok`, in plain words. */
  hint: z.string().optional(),
});
export type RequirementCheck = z.infer<typeof requirementCheckSchema>;

/** The installs the server can start for the missing requirements on this machine. */
export const requirementInstallNameSchema = z.enum(['xcode-clt']);
export type RequirementInstallName = z.infer<typeof requirementInstallNameSchema>;

export const requirementsReportSchema = z.object({
  git: requirementCheckSchema,
  /** Offered only while it would fix something that is missing. */
  installable: z.array(requirementInstallNameSchema).readonly(),
});
export type RequirementsReport = z.infer<typeof requirementsReportSchema>;
