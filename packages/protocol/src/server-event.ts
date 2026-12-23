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
import { lanAccessSchema } from './lan-access.js';
import { codedFieldsShape } from './message-text.js';
import { pendingQuestionSchema } from './pending-question.js';
import { offeredPreviewSchema, previewModeSchema, previewNameSchema, previewRunStateSchema, previewWatchIdSchema, previewTargetSchema, previewTaskSchema } from './preview.js';
import { projectPreviewIssueSchema, recordedPreviewCommandsSchema } from './project-preview.js';
import { projectVariableIssueSchema, serviceVariableKeysSchema, serviceVariablesSchema } from './project-variables.js';
import { requirementInstallNameSchema, requirementsReportSchema } from './requirements.js';
import { settingsRestartSchema, settingViewSchema } from './settings.js';
import { skillDetailSchema, skillSummarySchema } from './skill.js';
import { speechDeviceSchema, speechModelOptionSchema, speechSetupStateSchema } from './speech.js';
import { appliedSquadSchema, squadSchema } from './squad.js';
import { userShellProblemSchema } from './user-shell.js';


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
  /**
   * The preview of a folder (`task` set for the folder of a task) in a `mode`, answering `preview.open`, `preview.retry`
   * and `preview.rebuild` and broadcast on every change. `previews` holds the web services a person can open, the same
   * in both modes (empty while the project has recorded none, which `configured` false says too); `state` is what it is
   * doing. Opening or retrying a preview without a build in `bundled` answers the state and starts nothing.
   */
  z.object({
    type: z.literal('preview.state'),
    project: z.string(),
    task: previewTaskSchema.optional(),
    mode: previewModeSchema,
    configured: z.boolean(),
    previews: z.array(offeredPreviewSchema),
    state: previewRunStateSchema,
  }),
  /**
   * The preview of a project was recorded again, by an agent or with the commands a person edited, and offers these
   * `previews`: panels showing it (its folder or a task folder) open it again.
   */
  z.object({ type: z.literal('preview.changed'), project: z.string(), previews: z.array(offeredPreviewSchema) }),
  /** Answers `preview.ticket` (same `requestId`) with the proxy port and a single-use ticket for the requesting connection. */
  z.object({
    type: z.literal('preview.ticket'),
    requestId: z.string(),
    project: z.string(),
    task: previewTaskSchema.optional(),
    service: previewNameSchema,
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
    service: previewNameSchema.optional(),
    reason: z.string(),
    ...codedFieldsShape,
  }),
  /**
   * Output of the reading `watchId`: with `reset`, `lines` is the whole output kept (empty when it starts over, as a new
   * run does) and `cut` says its beginning was dropped; without, `lines` follow the ones sent before.
   */
  z.object({ type: z.literal('preview.output'), watchId: previewWatchIdSchema, reset: z.boolean(), lines: z.array(z.string()), cut: z.boolean() }),
  /** Refuses a `preview.output.watch`: an unknown project, task or source, or too many readings at once. */
  z.object({ type: z.literal('preview.output.refused'), watchId: previewWatchIdSchema, reason: z.string(), ...codedFieldsShape }),
  /** Answers `project.preview.get`: the commands of the project's recorded preview and its `revision`, both `null` while none is recorded. */
  z.object({ type: z.literal('project.preview'), requestId: z.string(), project: z.string(), commands: recordedPreviewCommandsSchema.nullable(), revision: z.string().nullable() }),
  /**
   * Answers `project.preview.save`: `saved` with the new `revision`; `invalid` with every rule the commands break;
   * `conflict` when the preview changed since the person read it, with what it holds now; `refused` with why, which
   * also answers a `project.preview.get` the server refuses.
   */
  z.object({
    type: z.literal('project.preview.result'),
    requestId: z.string(),
    project: z.string(),
    result: z.discriminatedUnion('outcome', [
      z.object({ outcome: z.literal('saved'), revision: z.string() }),
      z.object({ outcome: z.literal('invalid'), issues: z.array(projectPreviewIssueSchema) }),
      z.object({ outcome: z.literal('conflict'), commands: recordedPreviewCommandsSchema.nullable(), revision: z.string().nullable() }),
      z.object({ outcome: z.literal('refused'), reason: z.string(), ...codedFieldsShape }),
    ]),
  }),
  /** Answers `project.variables.get`: the variables of each service of the recorded preview and the `revision` they were read at. */
  z.object({ type: z.literal('project.variables'), requestId: z.string(), project: z.string(), services: z.array(serviceVariablesSchema), revision: z.string() }),
  /** Answers `project.variables.keys`: the keys of each service with whether each has a value; `missing` when some key has none. */
  z.object({ type: z.literal('project.variables.keyList'), requestId: z.string(), project: z.string(), services: z.array(serviceVariableKeysSchema), missing: z.boolean() }),
  /**
   * Answers `project.variables.save`: `saved` with the new `revision`; `invalid` with every rule the save breaks;
   * `conflict` when the variables changed since the person read them, with what they hold now; `refused` with why,
   * which also answers a `project.variables.get` or `project.variables.keys` the server refuses.
   */
  z.object({
    type: z.literal('project.variables.result'),
    requestId: z.string(),
    project: z.string(),
    result: z.discriminatedUnion('outcome', [
      z.object({ outcome: z.literal('saved'), revision: z.string() }),
      z.object({ outcome: z.literal('invalid'), issues: z.array(projectVariableIssueSchema) }),
      z.object({ outcome: z.literal('conflict'), services: z.array(serviceVariablesSchema), revision: z.string() }),
      z.object({ outcome: z.literal('refused'), reason: z.string(), ...codedFieldsShape }),
    ]),
  }),
  /** Broadcast when the variables of a project change, without values: `missing` says whether some key has no value. */
  z.object({ type: z.literal('project.variables.changed'), project: z.string(), missing: z.boolean() }),
  /** Answers `preview.targets` with the ids of the tasks whose folder exists. */
  z.object({ type: z.literal('preview.targets'), conversationId: z.string(), taskIds: z.array(z.string()) }),
  /**
   * The preview (a web service) the person chose for each project of the conversation. Answers `preview.choices` and is
   * sent to every connection when a choice of the conversation changes, whether the person or an agent made it.
   */
  z.object({ type: z.literal('preview.choices'), conversationId: z.string(), choices: z.record(z.string(), z.string()) }),
  /** Sent when the server wants open web pages of a conversation to open the preview panel on a target and, when given, one of its previews. */
  z.object({ type: z.literal('preview.focus'), conversationId: z.string().min(1), target: previewTargetSchema, service: previewNameSchema.optional() }),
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
  /** Answers `lan.access.get`, to the requester only, since the links carry the access token. */
  z.object({ type: z.literal('lan.access'), access: lanAccessSchema }),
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
    /** `process.platform` of the host, for the wording of the steps. */
    platform: z.string(),
  }),
  /** How the host runs the commands of the projects and agents: `null` when with the functions and aliases of the user's shell. */
  z.object({ type: z.literal('shell.status'), problem: userShellProblemSchema.nullable() }),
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
