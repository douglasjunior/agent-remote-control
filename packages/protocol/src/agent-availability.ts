import { z } from 'zod';


export const agentAvailabilitySchema = z.object({
  agentId: z.string(),
  displayName: z.string(),
  /** Its CLI resolves on the server's machine, by the rule that runs it. */
  installed: z.boolean(),
  /** The vendor's install instructions. */
  instructionsUrl: z.string(),
});
export type AgentAvailability = z.infer<typeof agentAvailabilitySchema>;
