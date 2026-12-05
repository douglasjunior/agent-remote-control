import { Inject, Injectable } from '@nestjs/common';

import { IAgentAuthPort } from '../../agent/ports/agent-auth.port.js';
import type { AgentSettings } from '../../orchestrator/models/agent-settings.model.js';
import type { TurnAttachment } from '../../orchestrator/models/turn-attachment.model.js';
import type { QuestionAnswerInput, QuestionPrompt, QuestionSubmission, UserQuestion } from '../../orchestrator/models/user-question.model.js';
import { IAgentConfigurationPort } from '../../orchestrator/ports/agent-configuration.port.js';
import { ITurnRetryPort } from '../../orchestrator/ports/turn-retry.port.js';
import { IUserQuestionPort } from '../../orchestrator/ports/user-question.port.js';
import type { AgentAuthChoice } from '../models/agent-auth-choice.model.js';
import type { ConversationInputResolution } from '../models/agent-config-outcome.model.js';
import { IAgentConfigSelectionStorePort } from '../ports/agent-config-selection-store.port.js';
import { AgentAuthRequestService } from '../services/agent-auth-request.service.js';
import { LanguageChangeRequestService } from '../services/language-change-request.service.js';

import { StartAgentConfigSelectionUseCase } from './start-agent-config-selection.use-case.js';
import { SubmitAgentConfigSelectionUseCase } from './submit-agent-config-selection.use-case.js';


const OPTION_NUMBER = /^\d+$/;
const QUESTION_REPLY = /^\s*(\d+)\s*:\s*([\s\S]+)$/;

export type ResolveConversationInputInput = {
  readonly conversationId: string;
  /** The text as typed; empty when the message carries only attachments. */
  readonly prompt: string;
  /** The files of the message, already fetched by the channel. */
  readonly attachments?: readonly TurnAttachment[];
};

/**
 * Decides what a typed message means in a Discord conversation: an answer, a menu choice, a language, the request
 * to retry a failed turn now, or a prompt for the agents. The text is taken as typed, and the attachments travel untouched to wherever the
 * message ends up: what a turn does with them, audio included, is the orchestrator's business.
 */
@Injectable()
export class ResolveConversationInputUseCase {
  constructor(
    @Inject(IAgentConfigSelectionStorePort)
    private readonly selectionStore: IAgentConfigSelectionStorePort,
    @Inject(IAgentConfigurationPort)
    private readonly configuration: IAgentConfigurationPort,
    private readonly startSelection: StartAgentConfigSelectionUseCase,
    private readonly submitSelection: SubmitAgentConfigSelectionUseCase,
    @Inject(IUserQuestionPort)
    private readonly userQuestions: IUserQuestionPort,
    @Inject(ITurnRetryPort)
    private readonly turnRetry: ITurnRetryPort,
    private readonly languageChangeRequests: LanguageChangeRequestService,
    private readonly agentAuthRequests: AgentAuthRequestService,
    @Inject(IAgentAuthPort)
    private readonly agentAuth: IAgentAuthPort,
  ) {}

  async execute(input: ResolveConversationInputInput): Promise<ConversationInputResolution> {
    const { conversationId, prompt } = input;
    const attachments = input.attachments ?? [];

    const open = this.userQuestions.openQuestions(conversationId);
    if (open.length > 0) {
      return this.answerRound(conversationId, open, prompt, attachments);
    }

    if (this.languageChangeRequests.isPending(conversationId)) {
      return this.changeLanguage(conversationId, prompt);
    }

    const loginAgentId = this.agentAuthRequests.loginAwaitingCode(conversationId);
    if (loginAgentId) {
      return { kind: 'agent_auth_code', agentId: loginAgentId, delivered: this.agentAuth.submitInput(loginAgentId, prompt) };
    }

    const authChoices = this.agentAuthRequests.pendingPick(conversationId);
    if (authChoices) {
      return this.pickAgentToLogIn(conversationId, authChoices, prompt);
    }

    if (await this.selectionStore.find(conversationId)) {
      const outcome = await this.submitSelection.execute({ conversationId, input: prompt });
      if (outcome.kind !== 'configured') {
        return outcome;
      }
      if (outcome.pendingMessage) {
        return this.execution(outcome.pendingMessage.prompt, outcome.pendingMessage.attachments, outcome.settings);
      }
      return { kind: 'configured', settings: outcome.settings };
    }

    if (this.turnRetry.retryNow(conversationId, { text: prompt, attachments })) {
      return { kind: 'retry_requested' };
    }

    if (await this.configuration.ensureSettings(conversationId) !== 'missing') {
      return this.execution(prompt, attachments);
    }

    const started = await this.startSelection.execute({ conversationId, pendingMessage: { prompt, attachments }, step: 'agent' });
    if (started.kind === 'unavailable') {
      return this.execution(prompt, attachments);
    }
    return started;
  }

  private execution(prompt: string, attachments: readonly TurnAttachment[], configured?: AgentSettings): ConversationInputResolution {
    return {
      kind: 'execute',
      prompt,
      ...(configured && { configured }),
      ...(attachments.length > 0 && { attachments }),
    };
  }

  /**
   * A reply that starts with the number of an open question and a colon answers that question; any other reply
   * answers the first one open.
   */
  private answerRound(
    conversationId: string,
    open: readonly QuestionPrompt[],
    text: string,
    attachments: readonly TurnAttachment[],
  ): ConversationInputResolution {
    const addressed = QUESTION_REPLY.exec(text);
    const addressedPrompt = addressed && open.find(({ number }) => number === Number(addressed[1]));
    const target = addressedPrompt || open[0]!;
    const answerText = addressedPrompt ? addressed[2]! : text;
    const submission = this.userQuestions.answerQuestion(conversationId, this.readAnswer(target.question, answerText, attachments), target.number)!;
    return this.describeSubmission(submission, target);
  }

  /** A whole number picks an option of a question that has them; any other text is the user's own answer. */
  private readAnswer(question: UserQuestion, text: string, attachments: readonly TurnAttachment[]): QuestionAnswerInput {
    const files = attachments.length > 0 ? { attachments } : {};
    const trimmed = text.trim();
    if (question.options.length > 0 && OPTION_NUMBER.test(trimmed)) {
      return { kind: 'option', optionIndex: Number(trimmed), ...files };
    }
    return { kind: 'text', text, ...files };
  }

  private async changeLanguage(conversationId: string, input: string): Promise<ConversationInputResolution> {
    const language = await this.configuration.setLanguage(input);
    if (!language) {
      return { kind: 'invalid_language' };
    }
    this.languageChangeRequests.cancel(conversationId);
    return { kind: 'language_set', language };
  }

  private pickAgentToLogIn(
    conversationId: string,
    choices: readonly AgentAuthChoice[],
    input: string,
  ): ConversationInputResolution {
    const trimmed = input.trim();
    if (trimmed === '0') {
      this.agentAuthRequests.cancelPick(conversationId);
      return { kind: 'agent_auth_closed' };
    }
    const agent = OPTION_NUMBER.test(trimmed) ? choices[Number(trimmed) - 1] : undefined;
    if (!agent) {
      return { kind: 'invalid_agent_auth_choice', count: choices.length };
    }
    this.agentAuthRequests.cancelPick(conversationId);
    return { kind: 'agent_auth_selected', agent };
  }

  private describeSubmission(submission: QuestionSubmission, target: QuestionPrompt): ConversationInputResolution {
    switch (submission.kind) {
      case 'answered':
        return { kind: 'answered', asker: submission.asker, ...(submission.next && { next: submission.next }) };
      case 'recorded':
        return { kind: 'answer_recorded', answered: submission.answered, remaining: submission.remaining };
      case 'invalid':
        return { kind: 'invalid_answer', prompt: submission.prompt };
      case 'closed':
        return { kind: 'invalid_answer', prompt: target };
    }
  }
}
