import { z } from 'zod';


export const agentInstallInfoSchema = z.object({
  agentId: z.string(),
  displayName: z.string(),
  /** Its command is on the server's `PATH`. */
  installed: z.boolean(),
  /** `manual` agents link to `instructionsUrl`; `bundled` ones come with the server. */
  method: z.enum(['bundled', 'package', 'script', 'manual']).optional(),
  instructionsUrl: z.string().optional(),
});
export type AgentInstallInfo = z.infer<typeof agentInstallInfoSchema>;
