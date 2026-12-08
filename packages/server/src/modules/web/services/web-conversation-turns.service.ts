import type { ConversationState } from '@agent-remote-control/protocol/conversation';
import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';
import { messageOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import type { UserMessageDelivery } from '../../orchestrator/models/conversation-turn.model.js';
import type { QuestionTimedOut } from '../../orchestrator/models/question-event.model.js';
import type { TurnRequest } from '../../orchestrator/models/turn-request.model.js';
import type { TurnResult } from '../../orchestrator/models/turn-result.model.js';
import { IAgentTurnPort } from '../../orchestrator/ports/agent-turn.port.js';
import { IUserQuestionPort } from '../../orchestrator/ports/user-question.port.js';
import { IConversationStorePort } from '../ports/conversation-store.port.js';

import { ConversationEntryService, type UserMessageEntry } from './conversation-entry.service.js';
import { WebConversationEventsService } from './web-conversation-events.service.js';


type TurnState = Exclude<ConversationState, 'idle'>;

export type TurnCallbacks = Pick<
  TurnRequest,
  'onActivity' | 'onDraft' | 'onDelegation' | 'onInterimMessage' | 'onQuestion' | 'onRetry' | 'onTranscription' | 'onDelivery'
>;

/**
 * The turns active in each conversation. The published state is derived from all of them, so a turn that
 * ends never reports idle while another one is still alive.
 */
@Injectable()
export class WebConversationTurnsService {
  private readonly logger = new Logger(WebConversationTurnsService.name);
  private readonly turns = new Map<string, Map<string, TurnState>>();

  constructor(
    private readonly events: WebConversationEventsService,
    @Inject(IConversationStorePort) private readonly store: IConversationStorePort,
    @Inject(IUserQuestionPort) private readonly userQuestions: IUserQuestionPort,
    @Inject(IAgentTurnPort) private readonly agentTurn: IAgentTurnPort,
    private readonly entries: ConversationEntryService,
  ) {}

  /**
   * Turns what the agents report into entries, ending with the result of the turn. The `message` that started it shows
   * how it reached the CEO; one that joined a running turn, or was cancelled before the CEO read it, gets no response
   * of its own.
   */
  async run(
    conversationId: string,
    turnId: string,
    execute: (callbacks: TurnCallbacks) => Promise<TurnResult>,
    message?: UserMessageEntry,
  ): Promise<void> {
    let delivery: UserMessageDelivery | undefined;
    const markRunning = (): void => this.markRunning(conversationId, turnId);
    const publish = (entry: ConversationEntry): void => {
      markRunning();
      void this.events.publishEntry(conversationId, entry);
    };

    const result = await execute({
      onActivity: (activity, role) => {
        const entry = this.entries.activity(activity, role, turnId);
        if (entry) {
          publish(entry);
        }
      },
      onDraft: (text) => {
        markRunning();
        this.events.publishDraft(conversationId, text);
      },
      onDelegation: (event) => {
        publish(this.entries.delegation(event));
        this.publishInterrupted(conversationId);
      },
      onInterimMessage: message => publish(this.entries.interim(message)),
      onQuestion: (event) => {
        if (event.kind === 'asked') {
          event.prompts.forEach(prompt => publish(this.entries.question(prompt)));
        } else {
          void this.publishQuestionTimedOut(conversationId, turnId, event);
        }
      },
      onRetry: (event) => {
        if (event.kind === 'scheduled') {
          publish(this.entries.retry(event.prompt));
        } else {
          this.events.closeOpenRetries(conversationId).catch(error => this.logger.error(`retry_not_closed: ${conversationId}: ${error instanceof Error ? error.message : String(error)}`));
        }
      },
      onTranscription: ({ transcripts, warnings }) => {
        warnings.forEach(warning => publish(this.entries.notice('warning', warning)));
        transcripts.forEach(({ name, text }) => publish(this.entries.notice('info', `🎙️ ${name}: ${text}`)));
      },
      onDelivery: (next) => {
        delivery = next;
        this.mark(conversationId, turnId, next === 'queued' ? 'queued' : 'running');
        if (message) {
          void this.events.publishEntry(conversationId, { ...message, delivery: next });
        }
      },
    });

    const { status } = result;
    if (status !== 'steered' && delivery !== 'cancelled') {
      await this.events.publishEntry(conversationId, this.entries.agentResponse({ ...result, status }));
    }
    this.end(conversationId, turnId);
    this.publishInterrupted(conversationId);
  }

  publishInterrupted(conversationId: string): void {
    this.events.publishInterrupted(conversationId, this.agentTurn.listInterruptedWork(conversationId));
  }

  begin(conversationId: string): string {
    const turnId = randomUUID();
    this.turnsOf(conversationId).set(turnId, 'running');
    this.reconcile(conversationId);
    return turnId;
  }

  markRunning(conversationId: string, turnId: string): void {
    this.mark(conversationId, turnId, 'running');
  }

  markQueued(conversationId: string, turnId: string): void {
    this.mark(conversationId, turnId, 'queued');
  }

  /** Safe to call more than once for the same turn. */
  end(conversationId: string, turnId: string): void {
    this.turnsOf(conversationId).delete(turnId);
    this.reconcile(conversationId);
  }

  private async publishQuestionTimedOut(conversationId: string, turnId: string, timedOut: QuestionTimedOut): Promise<void> {
    this.markRunning(conversationId, turnId);
    await this.publishTimedOutRound(conversationId, timedOut);
  }

  /** Closes the cards of the questions the timeout answered, then tells what was assumed and shows the round that follows. */
  async publishTimedOutRound(conversationId: string, timedOut: QuestionTimedOut): Promise<void> {
    for (const answered of timedOut.answered) {
      await this.events.closeQuestion(conversationId, answered.number, this.entries.questionAnswer(answered));
    }
    for (const entry of this.timedOutEntries(timedOut)) {
      await this.events.publishEntry(conversationId, entry);
    }
  }

  /** What was assumed on the user's behalf, then the round that follows. */
  private timedOutEntries({ asker, answered, timeoutMs, next }: QuestionTimedOut): ConversationEntry[] {
    const who = asker.projectName ? `${asker.roleName} (${asker.projectName})` : asker.roleName;
    const minutes = Math.max(1, Math.round(timeoutMs / 60_000));
    const assumed = answered.filter(({ optionNumber }) => optionNumber !== undefined).length;
    const outcome = assumed === 0
      ? messageOf('notice.noReplyDecides')
      : assumed === answered.length
        ? messageOf(assumed > 1 ? 'notice.noReplyAssumedAll' : 'notice.noReplyAssumedOne')
        : messageOf('notice.noReplyAssumedSome', { assumed, total: answered.length });
    return [
      this.entries.notice('warning', messageOf('notice.noReply', { minutes, who, detail: outcome.text, detailCode: outcome.code, ...outcome.params })),
      ...(next ?? []).map(prompt => this.entries.question(prompt)),
    ];
  }

  private mark(conversationId: string, turnId: string, state: TurnState): void {
    const turns = this.turnsOf(conversationId);
    if (turns.has(turnId)) {
      turns.set(turnId, state);
      this.reconcile(conversationId);
    }
  }

  private turnsOf(conversationId: string): Map<string, TurnState> {
    let turns = this.turns.get(conversationId);
    if (!turns) {
      turns = new Map();
      this.turns.set(conversationId, turns);
    }
    return turns;
  }

  private derive(conversationId: string): ConversationState {
    const states = [...this.turnsOf(conversationId).values()];
    if (states.length === 0) {
      return 'idle';
    }
    return states.every(state => state === 'queued') ? 'queued' : 'running';
  }

  /**
   * Publishes only a change. A conversation that becomes idle first closes the questions nothing can answer
   * any more, then persists its history. A question restored after a restart can still be answered with no turn
   * running.
   */
  private reconcile(conversationId: string): void {
    const state = this.derive(conversationId);
    if (state === this.events.stateOf(conversationId)) {
      return;
    }
    this.logger.log(`[Conversation State] ${state}`);
    if (state !== 'idle') {
      this.events.publishState(conversationId, state);
      return;
    }
    const closing = this.userQuestions.hasPendingQuestions(conversationId)
      ? Promise.resolve()
      : this.events.closeOpenQuestions(conversationId);
    this.events.publishState(conversationId, 'idle');
    void closing.then(() => this.store.flush(conversationId)).catch((error: unknown) => {
      this.logger.warn(`flush_failed: ${conversationId}: ${error instanceof Error ? error.message : String(error)}`);
    });
  }
}
