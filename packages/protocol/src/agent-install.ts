import { z } from 'zod';


export const agentInstallInfoSchema = z.object({
  agentId: z.string(),
  displayName: z.string(),
  /** Its CLI is on the server's `PATH`: the app installs none. */
  installed: z.boolean(),
  version: z.string().optional(),
  /** The vendor's install instructions. */
  instructionsUrl: z.string().optional(),
});
export type AgentInstallInfo = z.infer<typeof agentInstallInfoSchema>;
