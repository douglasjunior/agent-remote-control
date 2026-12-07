import { z } from 'zod';

import { agentAuthInfoSchema, agentLoginEventSchema } from './agent-auth.js';
import { agentAvailabilitySchema } from './agent-availability.js';
import { agentOptionSchema } from './agent-option.js';
import { roleProfileSchema } from './agent-profile.js';
import { agentQuotaReportSchema } from './agent-quota.js';
import { artifactDetailSchema, artifactSummarySchema } from './artifact.js';
import { attachmentSchema } from './attachment.js';
import { conversationEntrySchema } from './conversation-entry.js';
import { conversationStateSchema, conversationSummarySchema } from './conversation.js';
import { codedFieldsShape } from './message-text.js';
import { pendingQuestionSchema } from './pending-question.js';
import { previewModeSchema, previewPhaseSchema, previewStopReasonSchema, previewTargetSchema, previewTaskSchema } from './preview.js';
import { requirementInstallNameSchema, requirementsReportSchema } from './requirements.js';
import { settingsRestartSchema, settingViewSchema } from './settings.js';
import { skillDetailSchema, skillSummarySchema } from './skill.js';
import { speechCudaSchema, speechDeviceSchema, speechModelOptionSchema, speechSetupStateSchema } from './speech.js';
import { appliedSquadSchema, squadSchema } from './squad.js';


export const interruptedWorkSchema = z.object({
  id: z.string(),
  role: z.string(),
  roleName: z.string(),
  projectName: z.string().nullable(),
  summary: z.string(),
});

export type InterruptedWork = z.infer<typeof interruptedWorkSchema>;

/**
 * The place of an entry in its conversation's history, counted from 0. An entry keeps its position for good: the
 * history only replaces an entry in place or appends one.
 */
const entryPositionSchema = z.number().int().min(0);

const previewStateBase = z.object({
  type: z.literal('preview.state'),
  project: z.string(),
  task: previewTaskSchema.optional(),
  mode: previewModeSchema,
  revision: z.number().int().nonnegative(),
  configured: z.boolean(),
});

export const serverEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('auth.ok') }),
  /** What a connection may attach, sent after `auth.ok` and to every connection when the settings behind it change. */
  z.object({ type: z.literal('upload.limits'), maxBytes: z.number().int().positive(), maxAttachments: z.number().int().positive() }),
  z.object({ type: z.literal('auth.failed') }),
  z.object({ type: z.literal('pong') }),
  z.object({
    type: z.literal('conversation.list'),
    conversations: z.array(conversationSummarySchema),
  }),
  z.object({
    type: z.literal('conversation.created'),
    requestId: z.string(),
    conversation: conversationSummarySchema,
  }),
  z.object({ type: z.literal('conversation.updated'), conversation: conversationSummarySchema }),
  /** The latest entries of a conversation; the earlier ones come with `conversation.entries`. */
  z.object({
    type: z.literal('conversation.history'),
    conversationId: z.string(),
    entries: z.array(conversationEntrySchema),
    start: entryPositionSchema,
    state: conversationStateSchema,
    /** The response being written when the history was read; absent when there is none. */
    draft: z.string().optional(),
    /** The agents a server restart stopped, which the user can set going again. */
    interrupted: z.array(interruptedWorkSchema).optional(),
  }),
  z.object({
    type: z.literal('conversation.entry'),
    conversationId: z.string(),
    entry: conversationEntrySchema,
    position: entryPositionSchema,
  }),
  /** The entries right before the position the client asked for, `start` being the position of the first one. */
  z.object({
    type: z.literal('conversation.entries'),
    conversationId: z.string(),
    entries: z.array(conversationEntrySchema),
    start: entryPositionSchema,
  }),
  z.object({
    type: z.literal('conversation.draft'),
    conversationId: z.string(),
    /** The user-facing text of the response being written, whole at every event; empty when it is discarded. */
    text: z.string(),
  }),
  z.object({
    type: z.literal('conversation.interrupted'),
    conversationId: z.string(),
    interrupted: z.array(interruptedWorkSchema),
  }),
  z.object({
    type: z.literal('conversation.state'),
    conversationId: z.string(),
    state: conversationStateSchema,
  }),
  z.object({ type: z.literal('prompts.list'), requestId: z.string(), prompts: z.array(z.string()) }),
  z.object({
    type: z.literal('files.results'),
    requestId: z.string(),
    items: z.array(z.object({
      path: z.string(),
      kind: z.enum(['file', 'directory']),
      matches: z.array(z.number().int().min(0)),
    })),
    walking: z.boolean(),
  }),
  z.object({ type: z.literal('upload.ready'), uploadId: z.string() }),
  z.object({ type: z.literal('upload.ack'), uploadId: z.string(), index: z.number().int().min(0) }),
  z.object({ type: z.literal('upload.done'), uploadId: z.string(), attachment: attachmentSchema }),
  z.object({ type: z.literal('upload.failed'), uploadId: z.string(), reason: z.string(), ...codedFieldsShape }),
  z.object({ type: z.literal('agents.list'), agents: z.array(agentOptionSchema) }),
  /** The project folders of the workspace, the values an artifact's project takes. */
  z.object({ type: z.literal('projects.list'), projects: z.array(z.string()) }),
  /** Answers the requester of `project.create`; `setupError` is the end of the output of the setup command when it failed and the project exists anyway. */
  z.discriminatedUnion('ok', [
    z.object({ type: z.literal('project.result'), requestId: z.string(), ok: z.literal(true), project: z.string(), setupError: z.string().optional() }),
    z.object({ type: z.literal('project.result'), requestId: z.string(), ok: z.literal(false), error: z.string(), ...codedFieldsShape }),
  ]),
  /**
   * The state of a preview, answering `preview.open`, `preview.retry` and `preview.rebuild` and broadcast on every
   * change. `task` is set for the folder of a task. `configured` tells whether the project has recorded the command this
   * `mode` needs (the dev command, or the build command). A `stopped` preview says why in `reason`; while `starting`, `phase` is the step running; a `running` dev preview
   * has a `proxyPort`; a bundled one has none, since its page is served through the preview connection, and counts its
   * builds in `revision`. A `failed` preview carries the `phase` that failed, its `error` and the end of
   * the step's output in `logs`, which `logsCut` marks as shortened.
   */
  z.discriminatedUnion('status', [
    previewStateBase.extend({ status: z.literal('stopped'), reason: previewStopReasonSchema }),
    previewStateBase.extend({ status: z.literal('starting'), phase: previewPhaseSchema }),
    previewStateBase.extend({ status: z.literal('running'), proxyPort: z.number().int().positive().optional() }),
    previewStateBase.extend({ status: z.literal('failed'), phase: previewPhaseSchema, error: z.string(), ...codedFieldsShape, logs: z.array(z.string()), logsCut: z.boolean() }),
  ]),
  /** The commands of a project changed: panels showing a preview of it (its folder or a task folder) open it again. */
  z.object({ type: z.literal('preview.commands'), project: z.string() }),
  /** Answers `preview.ticket` (same `requestId`) with the proxy port and a single-use ticket for the requesting connection. */
  z.object({
    type: z.literal('preview.ticket'),
    requestId: z.string(),
    project: z.string(),
    task: previewTaskSchema.optional(),
    port: z.number().int().positive(),
    ticket: z.string().min(1),
  }),
  /**
   * Answers a preview command that cannot run: an unknown project or task, a task without a folder, or no command to run.
   * The refusal of a `preview.ticket` carries that command's `requestId`.
   */
  z.object({
    type: z.literal('preview.refused'),
    requestId: z.string().optional(),
    project: z.string(),
    task: previewTaskSchema.optional(),
    mode: previewModeSchema.optional(),
    reason: z.string(),
    ...codedFieldsShape,
  }),
  /** Answers `preview.targets` with the ids of the tasks whose folder exists. */
  z.object({ type: z.literal('preview.targets'), conversationId: z.string(), taskIds: z.array(z.string()) }),
  /** Sent when the server wants open web pages of a conversation to open the preview panel on a target. */
  z.object({ type: z.literal('preview.focus'), conversationId: z.string().min(1), target: previewTargetSchema }),
  /** Sent when the server wants open panels showing this preview target to reload their page. */
  z.object({ type: z.literal('preview.reload'), project: z.string().min(1), task: previewTaskSchema.optional() }),
  /** Every skill the agents read, built-in and the user's own. */
  z.object({ type: z.literal('skills.list'), skills: z.array(skillSummarySchema) }),
  /** Answers `skill.get`; `skill` is `null` when no skill has that name. */
  z.object({ type: z.literal('skill.detail'), name: z.string(), skill: skillDetailSchema.nullable() }),
  /** Answers the requester of `skill.delete`. */
  z.discriminatedUnion('ok', [
    z.object({ type: z.literal('skill.result'), requestId: z.string(), ok: z.literal(true) }),
    z.object({ type: z.literal('skill.result'), requestId: z.string(), ok: z.literal(false), error: z.string(), ...codedFieldsShape }),
  ]),
  /** Broadcast when a skill is deleted, so every open skills page drops it. */
  z.object({ type: z.literal('skill.deleted'), name: z.string() }),
  /** The artifacts of a conversation: each conversation keeps the board of its own mission. */
  z.object({ type: z.literal('artifacts.list'), conversationId: z.string(), artifacts: z.array(artifactSummarySchema) }),
  z.object({ type: z.literal('artifact.detail'), conversationId: z.string(), artifact: artifactDetailSchema }),
  /** Broadcast whenever an artifact changes, whoever changed it; a client showing its detail asks for it again. */
  z.object({ type: z.literal('artifact.updated'), conversationId: z.string(), artifact: artifactSummarySchema }),
  z.object({ type: z.literal('artifact.deleted'), conversationId: z.string(), id: z.string() }),
  /** Answers the requester of `artifact.create`, `artifact.update`, `artifact.comment` and `artifact.delete`. */
  z.discriminatedUnion('ok', [
    z.object({ type: z.literal('artifact.result'), conversationId: z.string(), requestId: z.string(), ok: z.literal(true), id: z.string() }),
    z.object({ type: z.literal('artifact.result'), conversationId: z.string(), requestId: z.string(), ok: z.literal(false), error: z.string(), ...codedFieldsShape }),
  ]),
  /** Every setting, answering `settings.get` and broadcast to every connection after a change. */
  z.object({ type: z.literal('settings'), settings: z.array(settingViewSchema), restart: settingsRestartSchema.optional() }),
  /** Answers the requester of `settings.set` and `settings.reset`, after the change was broadcast. */
  z.discriminatedUnion('ok', [
    z.object({ type: z.literal('settings.result'), requestId: z.string(), ok: z.literal(true) }),
    z.object({ type: z.literal('settings.result'), requestId: z.string(), ok: z.literal(false), error: z.string(), ...codedFieldsShape }),
  ]),
  /** Answers the requester of `settings.discord.test`. */
  z.discriminatedUnion('ok', [
    z.object({ type: z.literal('settings.discord.test.result'), ok: z.literal(true), botName: z.string(), guildName: z.string().optional() }),
    z.object({ type: z.literal('settings.discord.test.result'), ok: z.literal(false), error: z.string(), ...codedFieldsShape }),
  ]),
  /** Answers `questions.pending`, oldest first. */
  z.object({ type: z.literal('questions.pending'), questions: z.array(pendingQuestionSchema) }),
  /** Answers `remote.link.get` and follows every change: the link a phone opens to reach this host, `null` while remote access is off or misconfigured. */
  z.object({ type: z.literal('remote.link'), link: z.string().nullable() }),
  /** Answers `push.key`; the key is empty while push is off, since the host sends nothing then. */
  z.object({ type: z.literal('push.key'), enabled: z.boolean(), publicKey: z.string() }),
  /** Answers the requester of `push.subscribe` and `push.unsubscribe`. */
  z.discriminatedUnion('ok', [
    z.object({ type: z.literal('push.result'), requestId: z.string(), ok: z.literal(true) }),
    z.object({ type: z.literal('push.result'), requestId: z.string(), ok: z.literal(false), error: z.string(), ...codedFieldsShape }),
  ]),
  z.object({
    type: z.literal('quota.report'),
    reports: z.array(agentQuotaReportSchema).readonly(),
    fetchedAt: z.string(),
  }),
  z.object({ type: z.literal('quota.failed') }),
  z.object({
    type: z.literal('auth.status'),
    agents: z.array(agentAuthInfoSchema).readonly(),
    fetchedAt: z.string(),
  }),
  z.object({ type: z.literal('auth.status.failed') }),
  z.object({ type: z.literal('auth.login'), agentId: z.string(), event: agentLoginEventSchema }),
  z.object({ type: z.literal('agents.availability'), agents: z.array(agentAvailabilitySchema).readonly() }),
  z.object({ type: z.literal('requirements'), ...requirementsReportSchema.shape }),
  z.object({
    type: z.literal('requirements.install'),
    name: requirementInstallNameSchema,
    /** `started`: the system installer is open and the user finishes it there. */
    state: z.enum(['started', 'failed']),
    error: z.string().optional(),
    ...codedFieldsShape,
  }),
  /** Speech recognition on the host, sent after `auth.ok` and to every connection on each change; `model` is `STT_MODEL`. */
  z.object({
    type: z.literal('speech.status'),
    setup: speechSetupStateSchema,
    model: z.string(),
    models: z.array(speechModelOptionSchema).readonly(),
    /** The device of the last warm-up transcription; `null` until one has run. */
    device: speechDeviceSchema.nullable(),
    /** The name of a GPU that failed and is not used until a driver change; `null` when none did. */
    unusableGpu: z.string().nullable(),
    cuda: speechCudaSchema,
    /** `process.platform` of the host, for the wording of the steps. */
    platform: z.string(),
  }),
  z.object({ type: z.literal('models.list'), agentId: z.string(), models: z.array(agentOptionSchema) }),
  z.object({
    type: z.literal('efforts.list'),
    agentId: z.string(),
    modelId: z.string(),
    efforts: z.array(agentOptionSchema),
  }),
  z.object({
    type: z.literal('profiles'),
    conversationId: z.string(),
    configured: z.boolean(),
    profiles: z.array(roleProfileSchema),
    /** The squad the profiles were last copied from; absent when none was applied. */
    appliedSquad: appliedSquadSchema.optional(),
    /** Whether a role differs from the applied squad as it is saved now, or the squad was deleted; `false` without one. */
    customized: z.boolean(),
  }),
  /** Every squad, by name, answering `squads.list` and broadcast to every connection after a change. */
  z.object({ type: z.literal('squads'), squads: z.array(squadSchema) }),
  /** Sent when `question.answer` targets a question that is no longer the open one. */
  z.object({
    type: z.literal('question.rejected'),
    conversationId: z.string(),
    questionId: z.string(),
    message: z.string(),
    ...codedFieldsShape,
  }),
  z.object({
    type: z.literal('error'),
    message: z.string(),
    ...codedFieldsShape,
    conversationId: z.string().optional(),
  }),
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;

export function parseServerEvent(
  data: unknown,
): { ok: true; value: ServerEvent } | { ok: false; error: string } {
  const result = serverEventSchema.safeParse(data);
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, error: result.error.message };
}
