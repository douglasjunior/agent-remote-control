import { Injectable, Logger, Inject, type OnModuleInit } from '@nestjs/common';
import { type ClientUser, Events, type Message } from 'discord.js';

import type { TurnTranscription } from '../../orchestrator/models/audio-transcription.model.js';
import type { UserMessageDelivery } from '../../orchestrator/models/conversation-turn.model.js';
import type { DelegationEvent } from '../../orchestrator/models/delegation-event.model.js';
import type { QuestionEvent } from '../../orchestrator/models/question-event.model.js';
import type { TurnActivity } from '../../orchestrator/models/turn-activity.model.js';
import type { TurnAttachment } from '../../orchestrator/models/turn-attachment.model.js';
import type { TurnResult } from '../../orchestrator/models/turn-result.model.js';
import type { RetryEvent } from '../../orchestrator/models/turn-retry.model.js';
import { IAgentTurnPort } from '../../orchestrator/ports/agent-turn.port.js';
import { ITurnRetryPort } from '../../orchestrator/ports/turn-retry.port.js';
import { IUserQuestionPort } from '../../orchestrator/ports/user-question.port.js';
import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import { DiscordActivityFormatter } from '../formatters/discord-activity.formatter.js';
import { DiscordAttachmentService } from '../services/discord-attachment.service.js';
import { DiscordClientService } from '../services/discord-client.service.js';
import { DiscordConversationService } from '../services/discord-conversation.service.js';
import { DiscordThrottler } from '../services/discord-throttler.service.js';
import { DiscordTypingIndicator } from '../services/discord-typing-indicator.service.js';
import { buildConversationId, type ConversationKey, resolveConversationKey } from '../utils/conversation-key.util.js';


const DISCORD_MESSAGE_LIMIT = 2000;
const STEERED_NOTICE = '📨 *Message sent to the running agent. The reply will come with the current task\'s response.*';
const DELIVERED_NOTICE = '📨 *Message delivered to the CEO with the running task. The reply will come with its response.*';
const QUEUED_PROGRESS = '⏳ *The CEO is in the middle of a prompt: it reads this message with its next one.*';
const MESSAGE_CANCELLED_NOTICE = '⚠️ *Message cancelled before the CEO read it.*';

type SendableChannel = {
  send: (options: string | { content?: string; files?: string[] }) => Promise<any>;
  sendTyping?: () => Promise<unknown>;
};

type Conversation = ConversationKey & { readonly target: SendableChannel };

type ProgressMessage = {
  edit: (content: string) => Promise<unknown>;
  delete?: () => Promise<void>;
};

type TrackedMessage = {
  content?: string;
  edit: (content: string) => Promise<unknown>;
  delete?: () => Promise<unknown>;
};

type ThoughtTracker = {
  messages: TrackedMessage[];
  currentText: string;
  isDeleted?: boolean;
};

@Injectable()
export class DiscordMessageHandler implements OnModuleInit {
  private readonly logger = new Logger(DiscordMessageHandler.name);

  constructor(
    private readonly discordClientService: DiscordClientService,
    @Inject(IAgentTurnPort)
    private readonly agentTurn: IAgentTurnPort,
    @Inject(IUserQuestionPort)
    private readonly userQuestions: IUserQuestionPort,
    @Inject(ITurnRetryPort)
    private readonly turnRetry: ITurnRetryPort,
    private readonly discordConversation: DiscordConversationService,
    private readonly activityFormatter: DiscordActivityFormatter,
    private readonly attachmentService: DiscordAttachmentService,
    @Inject(IWorkspacePort)
    private readonly workspacePort: IWorkspacePort,
  ) {}

  onModuleInit(): void {
    this.discordClientService.on(Events.MessageCreate, (message) => {
      void this.handleMessage(message);
    });
  }

  async handleMessage(message: Message): Promise<void> {
    if (message.author?.bot) {
      return;
    }

    const clientUser = this.discordClientService.getClient().user;
    if (!clientUser || !(await this.acceptsMessage(message, clientUser))) {
      return;
    }

    let targetChannel: SendableChannel | null = null;

    try {
      const conversation = await this.openConversation(message);
      if (!conversation) {
        return;
      }
      const { channelId, threadId } = conversation;
      const conversationId = buildConversationId(conversation);
      targetChannel = conversation.target;

      const rawPrompt = this.cleanPrompt(message.content, clientUser.id);
      const attachments = message.attachments ? Array.from(message.attachments.values()) : [];
      const hasAttachments = attachments.length > 0;
      const authorName = message.author?.username ?? 'user';
      const authorId = message.author?.id ?? 'unknown';

      if (!rawPrompt && !hasAttachments) {
        this.logger.log(
          `[Empty Prompt] Received empty message from @${authorName} in channel=${channelId}, thread=${threadId ?? 'none'}`,
        );
        await targetChannel.send(
          'Hi! How can I help you today? Please send an instruction or task.',
        );
        return;
      }

      let turnAttachments: TurnAttachment[] | undefined;
      if (hasAttachments) {
        const validation = this.attachmentService.validateAttachments(attachments);
        if (!validation.valid) {
          await targetChannel.send(validation.reason);
          return;
        }

        turnAttachments = await this.attachmentService.downloadAttachments(
          conversationId,
          attachments,
        );
      }

      const quoted = this.discordConversation.hasPendingAgentAuth(conversationId)
        ? '[hidden: answer to an agent login]'
        : `"${rawPrompt.slice(0, 100)}${rawPrompt.length > 100 ? '...' : ''}"`;
      this.logger.log(
        `[Message Received] From @${authorName} (${authorId}) in channel=${channelId}, thread=${threadId ?? 'none'}: ${quoted}${hasAttachments ? ` (${attachments.length} attachment(s))` : ''}`,
      );

      const resolution = await DiscordTypingIndicator.during(targetChannel, () =>
        this.discordConversation.resolveInput({
          conversationId,
          prompt: rawPrompt,
          ...(turnAttachments && turnAttachments.length > 0 ? { attachments: turnAttachments } : {}),
        }));

      if (resolution.kind === 'selection') {
        await this.sendChunks(targetChannel, this.activityFormatter.formatSelection(resolution.selection));
        return;
      }
      if (resolution.kind === 'invalid') {
        await this.sendChunks(targetChannel, this.activityFormatter.formatInvalidSelection(resolution.selection));
        return;
      }
      if (resolution.kind === 'configured') {
        await targetChannel.send(this.activityFormatter.formatConfigured(resolution.settings));
        return;
      }
      if (resolution.kind === 'answer_recorded') {
        await targetChannel.send(this.activityFormatter.formatAnswerRecorded(resolution.answered, resolution.remaining));
        return;
      }
      if (resolution.kind === 'invalid_answer') {
        await this.sendChunks(targetChannel, this.activityFormatter.formatInvalidAnswer(resolution.prompt));
        return;
      }
      if (resolution.kind === 'already_answered') {
        await targetChannel.send(this.activityFormatter.formatAnswerAlreadyGiven());
        return;
      }
      if (resolution.kind === 'answered') {
        await targetChannel.send(this.activityFormatter.formatAnswersSent(resolution.asker));
        if (resolution.next) {
          await this.sendChunks(targetChannel, this.activityFormatter.formatQuestions(resolution.next));
        }
        return;
      }
      if (resolution.kind === 'retry_requested') {
        await targetChannel.send(this.activityFormatter.formatRetryRequested());
        return;
      }
      if (resolution.kind === 'language_set') {
        await targetChannel.send(this.activityFormatter.formatLanguageSet(resolution.language));
        return;
      }
      if (resolution.kind === 'invalid_language') {
        await targetChannel.send(this.activityFormatter.formatInvalidLanguage());
        return;
      }
      if (resolution.kind === 'agent_auth_selected') {
        await this.discordConversation.startAgentLogin(conversationId, resolution.agent, targetChannel);
        return;
      }
      if (resolution.kind === 'invalid_agent_auth_choice') {
        await targetChannel.send(this.activityFormatter.formatInvalidAgentAuthChoice(resolution.count));
        return;
      }
      if (resolution.kind === 'agent_auth_closed') {
        await targetChannel.send(this.activityFormatter.formatAgentAuthClosed());
        return;
      }
      if (resolution.kind === 'agent_auth_code') {
        await message.delete().catch(() => undefined);
        await targetChannel.send(resolution.delivered
          ? this.activityFormatter.formatAgentLoginCodeReceived()
          : this.activityFormatter.formatAgentLoginCodeRejected());
        return;
      }
      if (resolution.kind === 'profiles_menu') {
        await this.sendChunks(targetChannel, this.activityFormatter.formatSelection(resolution.selection));
        return;
      }
      if (resolution.kind === 'profiles_updated') {
        await this.sendChunks(
          targetChannel,
          [
            this.activityFormatter.formatProfilesUpdated(resolution.updatedRoles, resolution.profile),
            this.activityFormatter.formatSelection(resolution.selection),
          ].join('\n\n'),
        );
        return;
      }
      if (resolution.kind === 'profiles_closed') {
        await targetChannel.send(this.activityFormatter.formatProfilesClosed());
        return;
      }
      if (resolution.kind === 'squad_applied') {
        await targetChannel.send(this.activityFormatter.formatSquadApplied(resolution.squadName));
        return;
      }
      if (resolution.kind === 'squad_failed') {
        await targetChannel.send(this.activityFormatter.formatSquadFailed(resolution.error));
        return;
      }
      if (resolution.kind === 'squad_closed') {
        await targetChannel.send(this.activityFormatter.formatSquadClosed());
        return;
      }
      if (resolution.configured) {
        await targetChannel.send(this.activityFormatter.formatConfigured(resolution.configured));
      }
      const { prompt, attachments: remainingAttachments } = resolution;

      const progressMessage: ProgressMessage = await targetChannel.send(
        '⏳ *Starting...*',
      );
      let cleanInitialProgressPromise: Promise<void> | null = null;
      const cleanInitialProgress = (): Promise<void> => {
        cleanInitialProgressPromise ??= progressMessage.delete?.().catch(() => undefined) ?? Promise.resolve();
        return cleanInitialProgressPromise;
      };

      const throttler = new DiscordThrottler({ intervalMs: 1500 });
      const toolMessages = new Map<string, Promise<TrackedMessage | null>>();
      const thoughtTrackers = new Map<string, ThoughtTracker>();
      let delegationChain = Promise.resolve();

      const typing = new DiscordTypingIndicator(targetChannel);
      typing.start();

      const onActivity = (activity: TurnActivity, role: string): void => {
        typing.keepAlive();
        void cleanInitialProgress();

        if (activity.kind === 'skill') {
          this.logger.log(`📘 [Skill ${activity.action}: ${activity.status}] ${activity.names.join(', ')} (role: ${role})`);
          void (targetChannel!.send(this.activityFormatter.formatActivity(activity, role)!) as Promise<unknown>).catch((error: unknown) => {
            this.logger.warn(`Failed to send skill message: ${this.describeError(error)}`);
          });
          return;
        }

        if (activity.kind === 'thought') {
          if (activity.final) {
            this.logger.log(`💭 [Agent Thought] ${activity.text.trim()}`);
          }

          if (activity.removed) {
            const tracker = thoughtTrackers.get(activity.id);
            if (tracker) {
              tracker.isDeleted = true;
              thoughtTrackers.delete(activity.id);
              for (const msg of tracker.messages) {
                if (typeof msg?.delete === 'function') {
                  void msg.delete().catch(() => undefined);
                }
              }
            }
            return;
          }

          const formatted = this.activityFormatter.formatActivity(activity);
          if (!formatted) {
            return;
          }

          let tracker = thoughtTrackers.get(activity.id);
          if (!tracker) {
            tracker = { messages: [], currentText: '' };
            thoughtTrackers.set(activity.id, tracker);
          }
          tracker.currentText = formatted;

          throttler.schedule(async () => {
            await this.syncThoughtMessages(thoughtTrackers, targetChannel!);
          });
          return;
        }

        if (activity.kind === 'tool') {
          this.logger.log(
            `🔧 [Tool Call: ${activity.status}] ${activity.title} (callId: ${activity.toolCallId})`,
          );

          const formatted = this.activityFormatter.formatActivity(activity);
          if (!formatted) {
            return;
          }

          if (activity.status === 'in_progress') {
            const sendPromise = (targetChannel!.send(formatted) as Promise<TrackedMessage>).catch((error: unknown): null => {
              this.logger.warn(`Failed to send tool call message: ${this.describeError(error)}`);
              return null;
            });
            toolMessages.set(activity.toolCallId, sendPromise);
            return;
          }

          if (activity.status === 'completed' || activity.status === 'failed') {
            const prevPromise = toolMessages.get(activity.toolCallId);
            const editPromise = (prevPromise ?? Promise.resolve<TrackedMessage | null>(null))
              .then(async (msg): Promise<TrackedMessage | null> => {
                if (msg && typeof msg.edit === 'function') {
                  await msg.edit(formatted);
                  return msg;
                }
                return (await targetChannel!.send(formatted)) as TrackedMessage;
              })
              .catch((error: unknown): null => {
                this.logger.warn(`Failed to update tool call message: ${this.describeError(error)}`);
                return null;
              });
            toolMessages.set(activity.toolCallId, editPromise);
          }
        }
      };

      /** Sends what the turn reports once what was being written is out, keeping the typing going; a failure to send is logged and goes no further. */
      const announce = (failure: string, send: () => Promise<unknown>): void => {
        typing.keepAlive();
        void cleanInitialProgress();

        delegationChain = delegationChain.then(async () => {
          await throttler.flush();
          try {
            await send();
          } catch (error) {
            this.logger.warn(`Failed to ${failure}: ${this.describeError(error)}`);
          }
        });
      };

      const onDelegation = (event: DelegationEvent): void => {
        if (event.phase === 'cancelled') {
          return;
        }
        announce('announce the delegation', async () => {
          if (event.phase === 'finished' && event.response.trim()) {
            await this.sendChunks(
              targetChannel!,
              this.activityFormatter.formatDelegateResult(event),
              this.activityFormatter.formatDelegateFooter(event),
            );
          }
          await targetChannel!.send(this.activityFormatter.formatDelegation(event));
        });
      };

      const onInterimMessage = (text: string): void => {
        announce('send the interim message', () => this.sendChunks(targetChannel!, text));
      };

      const onTranscription = ({ transcripts, warnings }: TurnTranscription): void => {
        announce('send the transcription', async () => {
          for (const warning of warnings) {
            await targetChannel!.send(`⚠️ ${warning.text}`);
          }
          if (transcripts.length > 0) {
            await this.sendChunks(targetChannel!, this.activityFormatter.formatTranscripts(transcripts));
          }
        });
      };

      const onQuestion = (event: QuestionEvent): void => {
        const messages = event.kind === 'asked'
          ? [this.activityFormatter.formatQuestions(event.prompts)]
          : [this.activityFormatter.formatQuestionTimedOut(event), ...(event.next ? [this.activityFormatter.formatQuestions(event.next)] : [])];
        announce('send the question', async () => {
          for (const message of messages) {
            await this.sendChunks(targetChannel!, message);
          }
        });
      };

      const onRetry = (event: RetryEvent): void => {
        if (event.kind === 'scheduled') {
          announce('send the retry', () => this.sendChunks(targetChannel!, this.activityFormatter.formatRetry(event.prompt)));
        }
      };

      let delivery: UserMessageDelivery | undefined;
      let result: TurnResult;
      try {
        result = await this.agentTurn.executeTurn({
          conversationId,
          userId: message.author.id,
          prompt,
          workspacePath: this.workspacePort.getBaseDirectory(),
          agentRole: 'CEO',
          ...(remainingAttachments ? { attachments: remainingAttachments } : {}),
          onActivity,
          onDelegation,
          onInterimMessage,
          onQuestion,
          onRetry,
          onTranscription,
          onDelivery: (next) => {
            delivery = next;
            if (next === 'queued') {
              void progressMessage.edit(QUEUED_PROGRESS).catch(() => undefined);
            }
          },
        });
      } finally {
        typing.stop();
      }

      await cleanInitialProgress();
      await delegationChain;
      await throttler.flush();
      throttler.destroy();
      await Promise.allSettled(toolMessages.values());

      await this.sendTurnResult(targetChannel, conversationId, result, delivery);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(`Error processing Discord message: ${errorMessage}`);
      if (targetChannel) {
        await this.sendChunks(
          targetChannel,
          `❌ **An error occurred while processing your request:** ${errorMessage}`,
        ).catch((sendError: unknown) => {
          this.logger.warn(`Failed to report the error to Discord: ${String(sendError)}`);
        });
      }
    }
  }

  private async syncThoughtMessages(
    thoughtTrackers: Map<string, ThoughtTracker>,
    targetChannel: SendableChannel,
  ): Promise<void> {
    for (const tracker of thoughtTrackers.values()) {
      if (tracker.isDeleted) {
        continue;
      }
      const chunks = this.activityFormatter.splitMessage(
        tracker.currentText,
        DISCORD_MESSAGE_LIMIT,
      );
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!;
        const existingMessage = tracker.messages[i];
        if (existingMessage) {
          if (
            existingMessage.content !== chunk
            && typeof existingMessage.edit === 'function'
          ) {
            try {
              await existingMessage.edit(chunk);
              existingMessage.content = chunk;
            } catch (error) {
              this.logger.warn(`Failed to update thought message: ${this.describeError(error)}`);
            }
          }
        } else {
          try {
            const sent = (await targetChannel.send(chunk)) as TrackedMessage | null | undefined;
            if (tracker.isDeleted) {
              if (typeof sent?.delete === 'function') {
                void sent.delete().catch(() => undefined);
              }
              break;
            }
            if (!sent) {
              break;
            }
            sent.content ??= chunk;
            tracker.messages.push(sent);
          } catch (error) {
            this.logger.warn(`Failed to send thought message: ${this.describeError(error)}`);
            break;
          }
        }
      }
    }
  }

  private describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private async acceptsMessage(message: Message, bot: ClientUser): Promise<boolean> {
    const isBotMentioned = message.mentions.has(bot, {
      ignoreEveryone: true,
      ignoreRoles: true,
    });
    if (isBotMentioned || message.channel?.isDMBased()) {
      return true;
    }
    if (!message.channel?.isThread()) {
      return false;
    }
    if (message.channel.ownerId === bot.id) {
      return true;
    }
    const conversationId = buildConversationId(resolveConversationKey(message.channelId, message.channel));
    return this.userQuestions.hasPendingQuestions(conversationId)
      || this.turnRetry.hasPendingRetry(conversationId)
      || this.discordConversation.hasPendingLanguageChange(conversationId)
      || this.discordConversation.hasPendingAgentAuth(conversationId)
      || await this.discordConversation.hasActiveConfigSelection(conversationId);
  }

  private async openConversation(message: Message): Promise<Conversation | null> {
    if (message.channel.isDMBased()) {
      if (!('send' in message.channel)) {
        return null;
      }
      return { channelId: message.channelId, target: message.channel };
    }
    if (message.channel.isThread()) {
      return { ...resolveConversationKey(message.channelId, message.channel), target: message.channel };
    }
    const thread = await message.startThread({
      name: message.cleanContent.slice(0, 50).trim() || 'Agent Session',
      autoArchiveDuration: 60,
    });
    return { channelId: message.channelId, threadId: thread.id, target: thread };
  }

  /** `delivery` is how the message reached the CEO when it found a turn running. */
  private async sendTurnResult(
    targetChannel: SendableChannel,
    conversationId: string,
    result: TurnResult,
    delivery: UserMessageDelivery | undefined,
  ): Promise<void> {
    const footer = result.agentInfo
      ? this.activityFormatter.formatAgentFooter(result.agentInfo, result.usage)
      : '';

    if (result.status === 'completed') {
      this.logger.log(
        `[Response Sent] Turn completed for conversation ${conversationId}. Length: ${result.response.length} chars`,
      );
      await this.sendChunks(
        targetChannel,
        result.response || '✅ *Task completed with no response message.*',
        footer,
        result.attachments,
      );
      return;
    }

    if (result.status === 'steered') {
      this.logger.log(`[Turn Joined] The message joined the running turn of conversation ${conversationId} (${delivery})`);
      await targetChannel.send(delivery === 'steered' ? STEERED_NOTICE : DELIVERED_NOTICE);
      return;
    }

    if (delivery === 'cancelled') {
      this.logger.warn(`[Message Cancelled] A stop cancelled the message waiting in conversation ${conversationId}`);
      await targetChannel.send(MESSAGE_CANCELLED_NOTICE);
      return;
    }

    if (result.status === 'cancelled') {
      this.logger.warn(
        `[Turn Cancelled] Active turn was cancelled for conversation ${conversationId}`,
      );
      await this.sendChunks(targetChannel, '⚠️ **Turn cancelled by the user.**', footer, result.attachments);
      return;
    }

    this.logger.error(
      `[Turn Failed] Turn execution failed for conversation ${conversationId}: ${result.errorMessage}`,
    );
    await this.sendChunks(
      targetChannel,
      `❌ **Execution error**: ${result.errorMessage || 'Unknown failure.'}`,
      footer,
      result.attachments,
    );
  }

  private async sendChunks(
    targetChannel: SendableChannel,
    content: string,
    footer = '',
    attachments?: readonly string[],
  ): Promise<void> {
    const limit = footer ? DISCORD_MESSAGE_LIMIT - footer.length - 1 : DISCORD_MESSAGE_LIMIT;
    const chunks = this.activityFormatter.splitMessage(this.activityFormatter.stripLocalLinks(content), limit);
    for (const [index, chunk] of chunks.entries()) {
      const isLast = index === chunks.length - 1;
      const messageContent = isLast && footer ? `${chunk}\n${footer}` : chunk;

      if (isLast && attachments && attachments.length > 0) {
        try {
          await targetChannel.send({ content: messageContent, files: [...attachments] });
        } catch (error) {
          this.logger.warn(
            `[Attachment Fallback] Failed to send attachments, falling back to text only: ${String(error)}`,
          );
          await targetChannel.send(messageContent);
        }
      } else {
        await targetChannel.send(messageContent);
      }
    }
  }

  private cleanPrompt(content: string, botId: string): string {
    const mentionRegex = new RegExp(`<@!?${botId}>`, 'g');
    return content.replace(mentionRegex, '').trim();
  }
}
