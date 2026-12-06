import { z } from 'zod';

import { attachmentSchema } from './attachment.js';
import { codedFieldsShape, messageParamsSchema } from './message-text.js';


/** The id of the warning recorded when a message arrives before the conversation has its agents; the web hides it once they are configured. */
export const NOT_CONFIGURED_NOTICE_ID = 'not-configured';

const entryBase = { id: z.string(), at: z.iso.datetime() };

/** The code and parameters the web app translates an `errorMessage` from. */
const errorCodedFieldsShape = { errorCode: z.string().optional(), errorParams: messageParamsSchema.optional() };

const agentInfoSchema = z.object({
  roleName: z.string(),
  agentName: z.string(),
  modelName: z.string().optional(),
  effortId: z.string().optional(),
  effortName: z.string().optional(),
});

export const conversationEntrySchema = z.discriminatedUnion('type', [
  z.object({
    ...entryBase,
    type: z.literal('user_message'),
    text: z.string(),
    attachments: z.array(attachmentSchema).optional(),
    /**
     * How a message sent while a turn ran reached the CEO: `queued` while it waits for the CEO's next prompt, then
     * `steered` into the prompt running, `delivered` with a later prompt, or `cancelled` by a stop before the CEO read
     * it. Absent for a message that started a turn of its own.
     */
    delivery: z.enum(['queued', 'steered', 'delivered', 'cancelled']).optional(),
  }),
  z.object({
    ...entryBase,
    type: z.literal('thought'),
    text: z.string(),
    removed: z.boolean().optional(),
    /** The role of the agent that produced the step. */
    role: z.string(),
  }),
  z.object({
    ...entryBase,
    type: z.literal('tool'),
    title: z.string(),
    status: z.enum(['pending', 'in_progress', 'completed', 'failed']),
    result: z.string().optional(),
    details: z.string().optional(),
    role: z.string(),
  }),
  /** A skill an agent read or wrote. */
  z.object({
    ...entryBase,
    type: z.literal('skill'),
    role: z.string(),
    action: z.enum(['read', 'write']),
    names: z.array(z.string()),
    status: z.enum(['completed', 'failed']),
    /** Whether a write created the skill rather than replacing it. */
    created: z.boolean().optional(),
    error: z.string().optional(),
  }),
  z.object({
    ...entryBase,
    type: z.literal('delegation'),
    /** Pairs the `started` entry with the entry that closes the same delegation and the `steered` ones in between. */
    delegationId: z.string(),
    /** `steered`: the CEO sent the running agent a new instruction (`prompt`), whose `summary` replaces the one before. */
    phase: z.enum(['started', 'steered', 'finished', 'failed', 'cancelled']),
    round: z.number().int(),
    role: z.string(),
    roleName: z.string(),
    projectName: z.string().optional(),
    /** The artifact the agent was delegated, which it holds until the delegation ends. */
    artifactId: z.string().optional(),
    /** One plain-language sentence from the CEO telling the user what the agent was asked to do. */
    summary: z.string(),
    /** What the CEO wrote for the agent. An entry stored without it reads as empty rather than being left out of the history. */
    prompt: z.string().default(''),
    response: z.string().optional(),
    /** Why the agent stopped; present when `phase` is `failed`. */
    errorMessage: z.string().optional(),
    ...errorCodedFieldsShape,
    agentInfo: agentInfoSchema.optional(),
    durationMs: z.number().optional(),
  }),
  z.object({ ...entryBase, type: z.literal('interim'), text: z.string() }),
  z.object({
    ...entryBase,
    type: z.literal('question'),
    askerRole: z.string(),
    askerRoleName: z.string(),
    projectName: z.string().optional(),
    text: z.string(),
    rationale: z.string().optional(),
    options: z.array(z.string()),
    /** 1-based option the agent recommends, assumed when the user does not answer in time. */
    recommendedIndex: z.number().int().optional(),
    /** `expiresAt` is epoch milliseconds; absent when the timeout is disabled. */
    timeout: z.object({ expiresAt: z.number(), durationMs: z.number() }).optional(),
    number: z.number().int(),
    total: z.number().int(),
    /** Whether the question can no longer be answered; the server closes it in place. */
    closed: z.boolean(),
    /** What the question was closed with; absent when it was closed without an answer. */
    answer: z.object({
      text: z.string(),
      /** 1-based option picked; absent when the user wrote their own answer. */
      optionNumber: z.number().int().optional(),
      /** The recommended option was taken because the round timed out. */
      assumed: z.boolean().optional(),
      attachments: z.array(attachmentSchema).optional(),
    }).optional(),
    message: z.string().optional(),
  }),
  z.object({
    ...entryBase,
    type: z.literal('retry'),
    /** The agent that failed. */
    roleName: z.string(),
    errorMessage: z.string(),
    ...errorCodedFieldsShape,
    /** The number of the retry the wait leads to, from 1. */
    attempt: z.number().int(),
    /** `expiresAt` is epoch milliseconds: when the retry happens without anyone asking for it. */
    timeout: z.object({ expiresAt: z.number(), durationMs: z.number() }),
    /** Whether the wait is over; the server closes it in place. */
    closed: z.boolean(),
  }),
  z.object({
    ...entryBase,
    type: z.literal('notice'),
    level: z.enum(['info', 'warning', 'error']),
    text: z.string(),
    ...codedFieldsShape,
  }),
  z.object({
    ...entryBase,
    type: z.literal('agent_response'),
    status: z.enum(['completed', 'cancelled', 'failed']),
    response: z.string(),
    errorMessage: z.string().optional(),
    ...errorCodedFieldsShape,
    agentInfo: agentInfoSchema.optional(),
  }),
]);
export type ConversationEntry = z.infer<typeof conversationEntrySchema>;
