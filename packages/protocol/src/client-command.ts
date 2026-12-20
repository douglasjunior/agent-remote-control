import { z } from 'zod';

import { agentLoginInputSchema } from './agent-auth.js';
import { artifactCommentSchema, artifactCreateInputSchema, artifactUpdateInputSchema } from './artifact.js';
import { attachmentSchema } from './attachment.js';
import {
  MAX_ATTACHMENT_NAME_LENGTH,
  MAX_ATTACHMENTS,
  MAX_CONVERSATION_TITLE_LENGTH,
  MAX_MENTION_QUERY_LENGTH,
  MAX_MESSAGE_LENGTH,
  BYTES_PER_MB,
  MAX_UPLOAD_MB,
  UPLOAD_CHUNK_BYTES,
} from './limits.js';
import { previewHostSchema, previewModeSchema, previewNameSchema, previewOutputSourceSchema, previewWatchIdSchema, previewTaskSchema } from './preview.js';
import { MAX_SENT_ENTRIES, previewCommandsSchema } from './project-preview.js';
import { serviceVariablesSchema } from './project-variables.js';
import { pushSubscriptionSchema } from './push.js';
import { requirementInstallNameSchema } from './requirements.js';
import { squadDescriptionSchema, squadNameSchema, squadProfileInputSchema } from './squad.js';


export const clientCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('auth'), token: z.string() }),
  /** Sent every few seconds by the web app once authenticated; a connection that stops answering `pong` is dropped. */
  z.object({ type: z.literal('ping') }),
  z.object({ type: z.literal('conversation.list') }),
  /** `draft` makes a conversation that no list shows until its first message is stored, for the attachments of that message; only the connection that created it can discard it. */
  z.object({ type: z.literal('conversation.create'), requestId: z.string(), draft: z.boolean().optional() }),
  z.object({ type: z.literal('conversation.history'), conversationId: z.string() }),
  /** Asks for the entries before `before`, the position of the oldest entry the client holds. */
  z.object({ type: z.literal('conversation.entries'), conversationId: z.string(), before: z.number().int().min(1) }),
  z.object({
    type: z.literal('conversation.rename'),
    conversationId: z.string(),
    title: z.string().trim().min(1).max(MAX_CONVERSATION_TITLE_LENGTH),
  }),
  /** Archives the conversation, or brings it back with `archived: false`; the answer is a `conversation.updated` to every connection. */
  z.object({ type: z.literal('conversation.archive'), conversationId: z.string(), archived: z.boolean() }),
  /** Deletes a draft that this connection created, with its uploads; any other conversation is left as it is and no event answers. */
  z.object({ type: z.literal('conversation.discard'), conversationId: z.string() }),
  z.object({
    type: z.literal('message.send'),
    conversationId: z.string(),
    text: z.string().trim().max(MAX_MESSAGE_LENGTH),
    attachments: z.array(attachmentSchema).max(MAX_ATTACHMENTS).optional(),
  }).refine(command => command.text.length > 0 || (command.attachments?.length ?? 0) > 0, {
    message: 'A message needs text or an attachment',
  }),
  z.object({
    type: z.literal('upload.start'),
    uploadId: z.string(),
    conversationId: z.string(),
    name: z.string().min(1).max(MAX_ATTACHMENT_NAME_LENGTH),
    size: z.number().int().min(0).max(MAX_UPLOAD_MB * BYTES_PER_MB),
  }),
  z.object({
    type: z.literal('upload.chunk'),
    uploadId: z.string(),
    index: z.number().int().min(0),
    dataBase64: z.string().max(Math.ceil(UPLOAD_CHUNK_BYTES / 3) * 4),
  }),
  z.object({ type: z.literal('upload.finish'), uploadId: z.string() }),
  z.object({ type: z.literal('upload.abort'), uploadId: z.string() }),
  z.object({ type: z.literal('turn.cancel'), conversationId: z.string() }),
  z.object({ type: z.literal('work.resume'), conversationId: z.string(), workId: z.string() }),
  /** Retries the failed turn of the conversation now, without waiting for the countdown. */
  z.object({ type: z.literal('retry.now'), conversationId: z.string() }),
  /** Ends the retries of the failed turn, so its error stands. */
  z.object({ type: z.literal('retry.stop'), conversationId: z.string() }),
  z.object({ type: z.literal('prompts.history'), requestId: z.string() }),
  z.object({ type: z.literal('files.search'), requestId: z.string(), query: z.string().max(MAX_MENTION_QUERY_LENGTH) }),
  z.object({ type: z.literal('files.close'), requestId: z.string() }),
  z.object({ type: z.literal('agents.list') }),
  z.object({ type: z.literal('projects.list') }),
  /**
   * Opens the preview of the web `service` (the project's first one when left out) in the project folder, or in the
   * folder of `task` when given, in `mode` (`dev` when left out): the server answers with the state of the folder's
   * preview and starts the setup, the service and the services it depends on, unless they run, start or failed. A
   * project that has recorded its preview always has it open; asking also counts as someone still looking.
   */
  z.object({ type: z.literal('preview.open'), project: z.string().min(1), task: previewTaskSchema.optional(), mode: previewModeSchema.optional(), service: previewNameSchema.optional() }),
  /**
   * Starts again what failed in the preview of `service`: a failed setup step and everything after it, or the failed
   * services the preview needs, which is how the panel recovers from a failure.
   */
  z.object({ type: z.literal('preview.retry'), project: z.string().min(1), task: previewTaskSchema.optional(), mode: previewModeSchema.optional(), service: previewNameSchema.optional() }),
  /** Builds a service of a bundled preview again, which is how its page shows the changes made since the last build. */
  z.object({ type: z.literal('preview.rebuild'), project: z.string().min(1), task: previewTaskSchema.optional(), service: previewNameSchema }),
  /**
   * Starts reading the output of a `source` of the preview of a folder in `mode`: a `preview.output` with what it holds,
   * then one with what it adds, until `preview.output.unwatch` or the connection closes. `watchId` names the reading.
   */
  z.object({
    type: z.literal('preview.output.watch'),
    watchId: previewWatchIdSchema,
    project: z.string().min(1),
    task: previewTaskSchema.optional(),
    mode: previewModeSchema,
    source: previewOutputSourceSchema,
  }),
  z.object({ type: z.literal('preview.output.unwatch'), watchId: previewWatchIdSchema }),
  /** Asks for the commands of the recorded preview of a project, answered by `project.preview`. */
  z.object({ type: z.literal('project.preview.get'), requestId: z.string(), project: z.string().min(1) }),
  /**
   * Saves the commands of the recorded preview of a project, read at `revision`, answered by `project.preview.result`:
   * the running previews of the project stop and open again with them.
   */
  z.object({ type: z.literal('project.preview.save'), requestId: z.string(), project: z.string().min(1), revision: z.string().min(1).max(64), commands: previewCommandsSchema }),
  /** Asks for the variables of each service of a project's recorded preview, answered by `project.variables`. */
  z.object({ type: z.literal('project.variables.get'), requestId: z.string(), project: z.string().min(1) }),
  /** Asks for the keys of each service of a project and whether each has a value, answered by `project.variables.keyList`. */
  z.object({ type: z.literal('project.variables.keys'), requestId: z.string(), project: z.string().min(1) }),
  /**
   * Saves the variables of the services of a project, read at `revision`, answered by `project.variables.result`. The
   * keys and values are not bounded here so the server answers `invalid` with every rule they break.
   */
  z.object({ type: z.literal('project.variables.save'), requestId: z.string(), project: z.string().min(1), revision: z.string().min(1).max(64), services: z.array(serviceVariablesSchema).max(MAX_SENT_ENTRIES) }),
  /** Asks which tasks of the conversation have a folder to preview. */
  z.object({ type: z.literal('preview.targets'), conversationId: z.string().min(1) }),
  /**
   * The person picked `service` as the preview of `project` for the conversation. The server keeps it and tells every
   * connection with `preview.choices`; a project or service that does not exist is answered by `preview.refused`.
   */
  z.object({ type: z.literal('preview.choose'), conversationId: z.string().min(1), project: z.string().min(1), service: previewNameSchema }),
  /** Asks for the previews the person chose in the conversation, answered by `preview.choices`. */
  z.object({ type: z.literal('preview.choices'), conversationId: z.string().min(1) }),
  /**
   * Issues a short-lived ticket to open the authenticated preview proxy for a running dev preview. `host` is the
   * hostname the page used to reach this server; the proxy answers only requests addressed to it.
   */
  z.object({ type: z.literal('preview.ticket'), requestId: z.string(), project: z.string().min(1), task: previewTaskSchema.optional(), service: previewNameSchema, host: previewHostSchema }),
  z.object({ type: z.literal('skills.list') }),
  z.object({ type: z.literal('skill.get'), name: z.string().min(1) }),
  z.object({ type: z.literal('skill.delete'), requestId: z.string(), name: z.string().min(1) }),
  z.object({ type: z.literal('artifacts.list'), conversationId: z.string() }),
  z.object({ type: z.literal('artifact.get'), conversationId: z.string(), id: z.string() }),
  z.object({ type: z.literal('artifact.create'), conversationId: z.string(), requestId: z.string(), artifact: artifactCreateInputSchema }),
  z.object({
    type: z.literal('artifact.update'),
    conversationId: z.string(),
    requestId: z.string(),
    id: z.string(),
    changes: artifactUpdateInputSchema,
  }),
  z.object({ type: z.literal('artifact.comment'), conversationId: z.string(), requestId: z.string(), id: z.string(), text: artifactCommentSchema }),
  z.object({ type: z.literal('artifact.delete'), conversationId: z.string(), requestId: z.string(), id: z.string() }),
  z.object({ type: z.literal('settings.get') }),
  /** Saves the values, by setting key (`USER_LANGUAGE` included), whole or not at all; the server checks each one. */
  z.object({
    type: z.literal('settings.set'),
    requestId: z.string(),
    changes: z.record(z.string().max(64), z.union([z.string().max(4096), z.number(), z.boolean()])),
  }),
  /** Removes the saved values, so the environment variable or the default applies again. */
  z.object({ type: z.literal('settings.reset'), requestId: z.string(), keys: z.array(z.string().max(64)).min(1) }),
  /** Restarts the server so the settings saved for a restart apply; `settings.result` answers only a refusal. */
  z.object({ type: z.literal('server.restart'), requestId: z.string() }),
  /** Tests a bot token typed in the form before it is saved (the saved one when absent), and the server id given. */
  z.object({ type: z.literal('settings.discord.test'), token: z.string().max(4096).optional(), guildId: z.string().max(64).optional() }),
  /** Asks for every question waiting for the user, in all conversations; `questions.pending` answers. */
  z.object({ type: z.literal('questions.pending') }),
  /** Asks for the remote link of this host; `remote.link` answers. */
  z.object({ type: z.literal('remote.link.get') }),
  /** Asks for the links devices of the local network open; `lan.access` answers the requester only. */
  z.object({ type: z.literal('lan.access.get') }),
  /** Asks for the VAPID public key a device subscribes to push with, and whether the host sends push at all. */
  z.object({ type: z.literal('push.key') }),
  /** Registers the device's push subscription, replacing the one it had; the page sends it on every connection. */
  z.object({ type: z.literal('push.subscribe'), requestId: z.string(), subscription: pushSubscriptionSchema }),
  z.object({ type: z.literal('push.unsubscribe'), requestId: z.string(), endpoint: z.string().max(2048) }),
  z.object({ type: z.literal('quota.get'), refresh: z.boolean().optional() }),
  z.object({ type: z.literal('auth.status'), refresh: z.boolean().optional() }),
  z.object({ type: z.literal('auth.login'), agentId: z.string() }),
  z.object({ type: z.literal('auth.input'), agentId: z.string(), text: agentLoginInputSchema }),
  z.object({ type: z.literal('auth.cancel'), agentId: z.string() }),
  /** Lists the agents and whether each is installed; `refresh` reads the user's `PATH` again first ("Check again"). */
  z.object({ type: z.literal('agents.availability'), refresh: z.boolean().optional() }),
  /** Checks what the server needs from the machine (`git`); `refresh` reads the user's `PATH` again first. */
  z.object({ type: z.literal('requirements.get'), refresh: z.boolean().optional() }),
  /** Starts the install of a missing requirement; only macOS has one (`xcode-clt`). */
  z.object({ type: z.literal('requirements.install'), name: requirementInstallNameSchema }),
  /** Downloads speech recognition, with `model` as the model to use from now on; every connection follows it with `speech.status`. */
  z.object({ type: z.literal('speech.install'), model: z.string().regex(/^[\w.-]+$/).optional() }),
  z.object({ type: z.literal('speech.cancel') }),
  /** Deletes what the setup downloaded. */
  z.object({ type: z.literal('speech.remove') }),
  z.object({ type: z.literal('models.list'), agentId: z.string() }),
  z.object({ type: z.literal('efforts.list'), agentId: z.string(), modelId: z.string() }),
  z.object({ type: z.literal('profiles.get'), conversationId: z.string() }),
  z.object({
    type: z.literal('profiles.set'),
    conversationId: z.string(),
    roles: z.array(z.string()).min(1).optional(),
    agentId: z.string(),
    modelId: z.string().optional(),
    effortId: z.string().optional(),
  }),
  z.object({ type: z.literal('squads.list') }),
  /** Creates a squad, or replaces the one with `id`; the answer is a `squads` to every connection, or an `error`. */
  z.object({
    type: z.literal('squads.save'),
    id: z.string().optional(),
    name: squadNameSchema,
    description: squadDescriptionSchema.optional(),
    isDefault: z.boolean(),
    profiles: z.record(z.string(), squadProfileInputSchema),
  }),
  z.object({ type: z.literal('squads.delete'), id: z.string() }),
  /** Copies the squad's profiles into the conversation; the answer is a `profiles` to every connection, or an `error`. */
  z.object({ type: z.literal('squads.apply'), conversationId: z.string(), squadId: z.string() }),
  z.object({
    type: z.literal('question.answer'),
    conversationId: z.string(),
    questionId: z.string(),
    answer: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('option'), optionIndex: z.number().int().min(1) }),
      z.object({
        kind: z.literal('text'),
        text: z.string().trim().max(MAX_MESSAGE_LENGTH),
        attachments: z.array(attachmentSchema).max(MAX_ATTACHMENTS).optional(),
      }).refine(answer => answer.text.length > 0 || (answer.attachments?.length ?? 0) > 0, {
        message: 'An answer needs text or an attachment',
      }),
    ]),
  }),
]);
export type ClientCommand = z.infer<typeof clientCommandSchema>;

export function parseClientCommand(
  data: unknown,
): { ok: true; value: ClientCommand } | { ok: false; error: string } {
  const result = clientCommandSchema.safeParse(data);
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, error: result.error.message };
}
