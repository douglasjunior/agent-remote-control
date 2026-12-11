import { z } from 'zod';


/** The name of the shell, such as `zsh` or `fish`. */
const shellSchema = z.string();

/**
 * Why the host runs commands without the functions and aliases of the user's shell: the shell is not one whose
 * functions it can load (`unsupported`), or its startup files failed (`failed`) or ran longer than `seconds` (`timedOut`).
 */
export const userShellProblemSchema = z.discriminatedUnion('reason', [
  z.object({ shell: shellSchema, reason: z.literal('unsupported') }),
  z.object({ shell: shellSchema, reason: z.literal('failed') }),
  z.object({ shell: shellSchema, reason: z.literal('timedOut'), seconds: z.number().int().positive() }),
]);

export type UserShellProblem = z.infer<typeof userShellProblemSchema>;
