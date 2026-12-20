import { parseClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { CodedText } from '@agent-remote-control/protocol/message-text';
import { failureOf, type MessageCode, messageOf, noteFrom, noteOf, reasonOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { ConversationLogContextService } from '../../logging/services/conversation-log-context.service.js';
import { GetLanAccessUseCase } from '../../way-in/use-cases/get-lan-access.use-case.js';
import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import { type IClientConnection, IClientTransportPort } from '../ports/client-transport.port.js';
import { IConversationStorePort } from '../ports/conversation-store.port.js';
import { WebAgentAuthService } from '../services/web-agent-auth.service.js';
import { WebAgentAvailabilityService } from '../services/web-agent-availability.service.js';
import { WebAgentQuotaService } from '../services/web-agent-quota.service.js';
import { WebArtifactsService } from '../services/web-artifacts.service.js';
import { WebConnectionRegistryService } from '../services/web-connection-registry.service.js';
import { WebConversationEventsService } from '../services/web-conversation-events.service.js';
import { WebDraftOwnersService } from '../services/web-draft-owners.service.js';
import { WebFileSearchSessionsService } from '../services/web-file-search-sessions.service.js';
import { WebPreviewOutputService } from '../services/web-preview-output.service.js';
import { WebPreviewService } from '../services/web-preview.service.js';
import { WebProjectPreviewService } from '../services/web-project-preview.service.js';
import { WebProjectVariablesService } from '../services/web-project-variables.service.js';
import { WebPushService } from '../services/web-push.service.js';
import { WebRemoteLinkService } from '../services/web-remote-link.service.js';
import { WebRequirementsService } from '../services/web-requirements.service.js';
import { WebSettingsService } from '../services/web-settings.service.js';
import { WebShellStatusService } from '../services/web-shell-status.service.js';
import { WebSkillsService } from '../services/web-skills.service.js';
import { WebSpeechService } from '../services/web-speech.service.js';
import { WebSquadsService } from '../services/web-squads.service.js';
import { WebUploadLimitsService } from '../services/web-upload-limits.service.js';
import { WebUploadSessionsService } from '../services/web-upload-sessions.service.js';
import { AnswerConversationQuestionUseCase } from '../use-cases/answer-conversation-question.use-case.js';
import { ApplyConversationSquadUseCase } from '../use-cases/apply-conversation-squad.use-case.js';
import { ArchiveConversationUseCase } from '../use-cases/archive-conversation.use-case.js';
import { CancelConversationTurnUseCase } from '../use-cases/cancel-conversation-turn.use-case.js';
import { CreateConversationUseCase } from '../use-cases/create-conversation.use-case.js';
import { DiscardDraftConversationUseCase } from '../use-cases/discard-draft-conversation.use-case.js';
import { GetConversationHistoryUseCase } from '../use-cases/get-conversation-history.use-case.js';
import { GetConversationProfilesUseCase } from '../use-cases/get-conversation-profiles.use-case.js';
import { ListAgentOptionsUseCase } from '../use-cases/list-agent-options.use-case.js';
import { ListConversationsUseCase } from '../use-cases/list-conversations.use-case.js';
import { ListEarlierConversationEntriesUseCase } from '../use-cases/list-earlier-conversation-entries.use-case.js';
import { ListPendingQuestionsUseCase } from '../use-cases/list-pending-questions.use-case.js';
import { ListPromptHistoryUseCase } from '../use-cases/list-prompt-history.use-case.js';
import { RenameConversationUseCase } from '../use-cases/rename-conversation.use-case.js';
import { ResumeConversationWorkUseCase } from '../use-cases/resume-conversation-work.use-case.js';
import { RetryConversationTurnUseCase } from '../use-cases/retry-conversation-turn.use-case.js';
import { SendConversationMessageUseCase } from '../use-cases/send-conversation-message.use-case.js';
import { SetConversationProfilesUseCase } from '../use-cases/set-conversation-profiles.use-case.js';
import { isOnServerMachine } from '../utils/server-machine.util.js';


export const AUTH_TIMEOUT_MS = 5_000;
export const AUTH_FAILED_CLOSE_CODE = 4401;

const LOGGED_COMMANDS: ReadonlySet<ClientCommand['type']> = new Set([
  'message.send',
  'question.answer',
  'turn.cancel',
  'work.resume',
  'auth.login',
  'auth.cancel',
  'requirements.install',
  'speech.install',
  'speech.cancel',
  'speech.remove',
  'artifact.create',
  'artifact.update',
  'artifact.comment',
  'artifact.delete',
  'settings.set',
  'settings.reset',
  'settings.discord.test',
  'server.restart',
  'squads.save',
  'squads.delete',
  'squads.apply',
  'push.subscribe',
  'push.unsubscribe',
  'preview.retry',
  'preview.rebuild',
  'project.preview.save',
  'project.variables.save',
]);

@Injectable()
export class WebConnectionHandler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WebConnectionHandler.name);
  private unsubscribe?: () => void;

  constructor(
    @Inject(IClientTransportPort) private readonly transport: IClientTransportPort,
    @Inject(IConversationStorePort) private readonly store: IConversationStorePort,
    private readonly accessToken: AccessTokenService,
    private readonly registry: WebConnectionRegistryService,
    private readonly events: WebConversationEventsService,
    private readonly listConversations: ListConversationsUseCase,
    private readonly createConversation: CreateConversationUseCase,
    private readonly getHistory: GetConversationHistoryUseCase,
    private readonly listEarlierEntries: ListEarlierConversationEntriesUseCase,
    private readonly sendMessage: SendConversationMessageUseCase,
    private readonly cancelTurn: CancelConversationTurnUseCase,
    private readonly agentOptions: ListAgentOptionsUseCase,
    private readonly getProfiles: GetConversationProfilesUseCase,
    private readonly setProfiles: SetConversationProfilesUseCase,
    private readonly answerQuestion: AnswerConversationQuestionUseCase,
    private readonly resumeWork: ResumeConversationWorkUseCase,
    private readonly retryTurn: RetryConversationTurnUseCase,
    private readonly promptHistory: ListPromptHistoryUseCase,
    private readonly fileSearch: WebFileSearchSessionsService,
    private readonly previewOutput: WebPreviewOutputService,
    private readonly projectPreview: WebProjectPreviewService,
    private readonly projectVariables: WebProjectVariablesService,
    private readonly uploads: WebUploadSessionsService,
    private readonly uploadLimits: WebUploadLimitsService,
    private readonly quota: WebAgentQuotaService,
    private readonly agentAuth: WebAgentAuthService,
    private readonly logContext: ConversationLogContextService,
    private readonly artifacts: WebArtifactsService,
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    private readonly renameConversation: RenameConversationUseCase,
    private readonly archiveConversation: ArchiveConversationUseCase,
    private readonly skills: WebSkillsService,
    private readonly settings: WebSettingsService,
    private readonly squads: WebSquadsService,
    private readonly applySquad: ApplyConversationSquadUseCase,
    private readonly remoteLinks: WebRemoteLinkService,
    private readonly lanAccess: GetLanAccessUseCase,
    private readonly pendingQuestions: ListPendingQuestionsUseCase,
    private readonly push: WebPushService,
    private readonly previews: WebPreviewService,
    private readonly agentAvailability: WebAgentAvailabilityService,
    private readonly requirements: WebRequirementsService,
    private readonly speech: WebSpeechService,
    private readonly discardDraft: DiscardDraftConversationUseCase,
    private readonly draftOwners: WebDraftOwnersService,
    private readonly shellStatus: WebShellStatusService,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.transport.onConnection(connection => this.accept(connection));
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  private accept(connection: IClientConnection): void {
    let authenticated = false;
    let rejected = false;

    const reject = () => {
      rejected = true;
      connection.send({ type: 'auth.failed' });
      connection.close(AUTH_FAILED_CLOSE_CODE, 'unauthorized');
    };

    const timer = setTimeout(reject, AUTH_TIMEOUT_MS);
    connection.onClose(() => {
      clearTimeout(timer);
      this.fileSearch.close(connection.id);
      this.previewOutput.close(connection.id);
      void this.uploads.releaseConnection(connection.id);
      this.draftOwners.release(connection.id);
    });

    connection.onMessage((data) => {
      if (rejected) {
        return;
      }
      const parsed = parseClientCommand(data);
      if (!authenticated) {
        clearTimeout(timer);
        if (parsed.ok && parsed.value.type === 'auth' && this.accessToken.verify(parsed.value.token)) {
          authenticated = true;
          connection.send({ type: 'auth.ok' });
          connection.send(this.uploadLimits.event());
          connection.send(this.speech.status());
          void this.shellStatus.sendTo(connection);
          this.registry.register(connection);
        } else {
          reject();
        }
        return;
      }
      if (!parsed.ok) {
        connection.send({ type: 'error', ...noteOf('command.invalid') });
        return;
      }
      const command = parsed.value;
      const conversationId = 'conversationId' in command ? command.conversationId : undefined;
      void this.logContext.run(conversationId, () => this.handle(connection, command)).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`command_failed: ${command.type}: ${message}`);
        connection.send({ type: 'error', ...noteOf('command.failed') });
      });
    });
  }

  /** Commands that change a turn are logged by type only: what the user wrote stays out of the log. */
  private handle(connection: IClientConnection, command: ClientCommand): Promise<void> {
    if (LOGGED_COMMANDS.has(command.type)) {
      this.logger.log(`[Command] ${command.type}`);
    }
    return this.route(connection, command);
  }

  private async route(connection: IClientConnection, command: ClientCommand): Promise<void> {
    switch (command.type) {
      case 'auth':
        return;
      case 'ping':
        connection.send({ type: 'pong' });
        return;
      case 'conversation.list':
        connection.send({ type: 'conversation.list', conversations: [...await this.listConversations.execute()] });
        return;
      case 'prompts.history':
        connection.send({ type: 'prompts.list', requestId: command.requestId, prompts: [...await this.promptHistory.execute()] });
        return;
      case 'files.search':
        this.fileSearch.search(connection, command.requestId, command.query);
        return;
      case 'files.close':
        this.fileSearch.close(connection.id, command.requestId);
        return;
      case 'upload.chunk':
        return this.uploads.chunk(connection, command);
      case 'upload.finish':
        return this.uploads.finish(connection, command.uploadId);
      case 'upload.abort':
        return this.uploads.abort(connection.id, command.uploadId);
      case 'agents.list':
        connection.send({ type: 'agents.list', agents: [...this.agentOptions.agents()] });
        return;
      case 'projects.list':
        connection.send({ type: 'projects.list', projects: [...await this.workspace.listProjectFolders()] });
        return;
      case 'preview.open':
      case 'preview.retry':
      case 'preview.rebuild':
      case 'preview.targets':
      case 'preview.ticket':
        return this.previews.handle(connection, command);
      case 'preview.output.watch':
        return this.previewOutput.watch(connection, command);
      case 'preview.output.unwatch':
        this.previewOutput.unwatch(connection.id, command.watchId);
        return;
      case 'project.preview.get':
      case 'project.preview.save':
        return this.projectPreview.handle(connection, command);
      case 'project.variables.get':
      case 'project.variables.keys':
      case 'project.variables.save':
        return this.projectVariables.handle(connection, command);
      case 'skills.list':
        connection.send({ type: 'skills.list', skills: await this.skills.list() });
        return;
      case 'skill.get':
        connection.send({ type: 'skill.detail', name: command.name, skill: await this.skills.get(command.name) });
        return;
      case 'skill.delete':
        connection.send({ type: 'skill.result', requestId: command.requestId, ...await this.skills.delete(command.name) });
        return;
      case 'settings.get':
        connection.send(await this.settings.settings());
        return;
      case 'settings.set':
        connection.send({ type: 'settings.result', requestId: command.requestId, ...await this.settings.set(command.changes, connection) });
        return;
      case 'settings.reset':
        connection.send({ type: 'settings.result', requestId: command.requestId, ...await this.settings.reset(command.keys, connection) });
        return;
      case 'server.restart': {
        const result = await this.settings.restart();
        if (!result.ok) {
          connection.send({ type: 'settings.result', requestId: command.requestId, ...result });
        }
        return;
      }
      case 'settings.discord.test':
        connection.send(await this.settings.testDiscord({ token: command.token, guildId: command.guildId }));
        return;
      case 'squads.list':
        connection.send({ type: 'squads', squads: await this.squads.list() });
        return;
      case 'squads.save': {
        const { type: _type, ...input } = command;
        this.reportFailure(connection, await this.squads.save(input));
        return;
      }
      case 'squads.delete':
        this.reportFailure(connection, await this.squads.delete(command.id));
        return;
      case 'questions.pending':
        connection.send({ type: 'questions.pending', questions: [...await this.pendingQuestions.execute()] });
        return;
      case 'remote.link.get':
        connection.send(this.remoteLinks.event());
        return;
      case 'lan.access.get':
        connection.send({ type: 'lan.access', access: this.lanAccess.execute({ onServerMachine: isOnServerMachine(connection) }) });
        return;
      case 'push.key':
        connection.send(await this.push.key());
        return;
      case 'push.subscribe':
        connection.send(await this.push.subscribe(command.requestId, command.subscription));
        return;
      case 'push.unsubscribe':
        connection.send(await this.push.unsubscribe(command.requestId, command.endpoint));
        return;
      case 'quota.get':
        return this.answerQuota(connection, command.refresh);
      case 'auth.status':
        return this.answerAuthStatus(connection, command.refresh);
      case 'auth.login':
        this.agentAuth.login(connection, command.agentId);
        return;
      case 'auth.input':
        if (!this.agentAuth.submitInput(command.agentId, command.text)) {
          connection.send({
            type: 'auth.login',
            agentId: command.agentId,
            event: { kind: 'failed', ...reasonOf('agentAuth.noCodeWaiting') },
          });
        }
        return;
      case 'auth.cancel':
        this.agentAuth.cancel(command.agentId);
        return;
      case 'agents.availability':
        return this.agentAvailability.list(connection, command.refresh);
      case 'requirements.get':
        return this.requirements.get(connection, command.refresh);
      case 'requirements.install':
        return this.requirements.install(connection, command.name);
      case 'speech.install':
        return this.speech.install(connection, command.model);
      case 'speech.cancel':
        this.speech.cancel();
        return;
      case 'speech.remove':
        return this.speech.remove();
      case 'models.list': {
        const models = await this.agentOptions.models(command.agentId);
        connection.send(models
          ? { type: 'models.list', agentId: command.agentId, models: [...models] }
          : { type: 'error', ...noteOf('profile.unknownAgent') });
        return;
      }
      case 'efforts.list': {
        const efforts = await this.agentOptions.efforts(command.agentId, command.modelId);
        connection.send(efforts
          ? { type: 'efforts.list', agentId: command.agentId, modelId: command.modelId, efforts: [...efforts] }
          : { type: 'error', ...noteOf('profile.unknownAgent') });
        return;
      }
      case 'conversation.create': {
        const conversation = await this.createConversation.execute(connection.id, command.draft);
        connection.send({ type: 'conversation.created', requestId: command.requestId, conversation });
        return;
      }
    }
    if (command.type === 'conversation.discard') {
      return this.discardDraft.execute(command.conversationId, connection.id);
    }
    if (!await this.store.exists(command.conversationId)) {
      connection.send({ type: 'error', ...noteOf('conversation.unknown'), conversationId: command.conversationId });
      return;
    }
    switch (command.type) {
      case 'conversation.history': {
        const { entries, start, state, draft, interrupted } = await this.getHistory.execute(command.conversationId);
        connection.send({
          type: 'conversation.history',
          conversationId: command.conversationId,
          entries: [...entries],
          start,
          state,
          ...(draft !== '' && { draft }),
          interrupted: [...interrupted],
        });
        return;
      }
      case 'conversation.entries': {
        const { entries, start } = await this.listEarlierEntries.execute(command.conversationId, command.before);
        connection.send({ type: 'conversation.entries', conversationId: command.conversationId, entries: [...entries], start });
        return;
      }
      case 'preview.choose':
      case 'preview.choices':
        return this.previews.handle(connection, command);
      case 'conversation.rename':
        return this.renameConversation.execute(command.conversationId, command.title);
      case 'conversation.archive':
        return this.archiveConversation.execute(command.conversationId, command.archived);
      case 'upload.start':
        return this.uploads.start(connection, command);
      case 'message.send':
        void this.sendMessage.execute(command.conversationId, command.text, command.attachments);
        return;
      case 'turn.cancel':
        await this.cancelTurn.execute(command.conversationId);
        return;
      case 'work.resume':
        void this.resumeWork.execute(command.conversationId, command.workId);
        return;
      case 'retry.now':
        return this.reportUnless(connection, command.conversationId, messageOf('retry.none'), () => this.retryTurn.now(command.conversationId));
      case 'retry.stop':
        return this.reportUnless(connection, command.conversationId, messageOf('retry.none'), () => this.retryTurn.stop(command.conversationId));
      case 'profiles.get': {
        const { profiles, ...state } = await this.getProfiles.execute(command.conversationId);
        connection.send({ type: 'profiles', conversationId: command.conversationId, ...state, profiles: [...profiles] });
        return;
      }
      case 'squads.apply': {
        const result = await this.applySquad.execute(command.conversationId, command.squadId);
        if (!result.ok) {
          connection.send({ type: 'error', ...noteFrom(result), conversationId: command.conversationId });
        }
        return;
      }
      case 'profiles.set': {
        const result = await this.setProfiles.execute(command);
        if (!result.ok) {
          connection.send({ type: 'error', ...noteFrom(result), conversationId: command.conversationId });
        }
        return;
      }
      case 'question.answer': {
        if (!await this.answerQuestion.execute(command.conversationId, command.questionId, command.answer)) {
          const rejected = noteOf('question.alreadyAnswered');
          this.logger.warn(`[Command Rejected] ${rejected.message}`);
          connection.send({ type: 'question.rejected', conversationId: command.conversationId, questionId: command.questionId, ...rejected });
        }
        return;
      }
      case 'artifacts.list':
        connection.send({ type: 'artifacts.list', conversationId: command.conversationId, artifacts: await this.artifacts.list(command.conversationId) });
        return;
      case 'artifact.get': {
        const artifact = await this.artifacts.detail(command.conversationId, command.id);
        connection.send(artifact
          ? { type: 'artifact.detail', conversationId: command.conversationId, artifact }
          : { type: 'error', ...noteFrom(failureOf('artifact.unknown', { id: command.id })), conversationId: command.conversationId });
        return;
      }
      case 'artifact.create':
        connection.send(await this.artifacts.create(command.conversationId, command.requestId, command.artifact));
        return;
      case 'artifact.update':
        connection.send(await this.artifacts.update(command.conversationId, command.requestId, command.id, command.changes));
        return;
      case 'artifact.comment':
        connection.send(await this.artifacts.comment(command.conversationId, command.requestId, command.id, command.text));
        return;
      case 'artifact.delete':
        connection.send(await this.artifacts.remove(command.conversationId, command.requestId, command.id));
    }
  }

  /** A refused change answers its requester only; a saved one reaches everybody through the `settings` or `squads` broadcast. */
  private reportFailure(connection: IClientConnection, outcome: { ok: true } | Refused): void {
    if (!outcome.ok) {
      connection.send({ type: 'error', ...noteFrom(outcome) });
    }
  }

  /** A background refresh that fails answers `quota.failed`: an `error` event would interrupt the settings sheet, which treats it as its own. */
  private async answerQuota(connection: IClientConnection, refresh: boolean | undefined): Promise<void> {
    try {
      const { reports, fetchedAt } = await this.quota.read(refresh);
      connection.send({ type: 'quota.report', reports, fetchedAt });
    } catch (error) {
      this.logger.warn(`quota_failed: ${error instanceof Error ? error.message : String(error)}`);
      connection.send({ type: 'quota.failed' });
    }
  }

  /** Like `quota.failed`, a failed background check answers `auth.status.failed`, never `error`. */
  private async answerAuthStatus(connection: IClientConnection, refresh: boolean | undefined): Promise<void> {
    try {
      const { agents, fetchedAt } = await this.agentAuth.read(refresh);
      connection.send({ type: 'auth.status', agents, fetchedAt });
    } catch (error) {
      this.logger.warn(`auth_status_failed: ${error instanceof Error ? error.message : String(error)}`);
      connection.send({ type: 'auth.status.failed' });
    }
  }

  private async reportUnless(
    connection: IClientConnection,
    conversationId: string,
    rejection: CodedText<MessageCode>,
    attempt: () => Promise<boolean>,
  ): Promise<void> {
    if (!await attempt()) {
      this.logger.warn(`[Command Rejected] ${rejection.text}`);
      connection.send({ type: 'error', message: rejection.text, code: rejection.code, ...(rejection.params && { params: rejection.params }), conversationId });
    }
  }
}
