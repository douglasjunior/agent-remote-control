import { z } from 'zod';


/** A question an agent asked and the user has not answered yet, with the conversation it waits in. */
export const pendingQuestionSchema = z.object({
  conversationId: z.string(),
  conversationTitle: z.string(),
  entryId: z.string(),
  askerRoleName: z.string(),
  projectName: z.string().optional(),
  text: z.string(),
  askedAt: z.iso.datetime(),
});
export type PendingQuestion = z.infer<typeof pendingQuestionSchema>;
