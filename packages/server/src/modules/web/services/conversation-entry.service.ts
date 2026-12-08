import type { Attachment } from '@agent-remote-control/protocol/attachment';
import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';
import type { CodedText } from '@agent-remote-control/protocol/message-text';
import { type MessageCode, messageOf } from '@agent-remote-control/protocol/server-message';
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import type { DelegationEvent } from '../../orchestrator/models/delegation-event.model.js';
import type { TurnActivity } from '../../orchestrator/models/turn-activity.model.js';
import type { TurnResult, TurnStatus } from '../../orchestrator/models/turn-result.model.js';
import type { RetryPrompt } from '../../orchestrator/models/turn-retry.model.js';
import type { AnsweredQuestion, QuestionAsker, QuestionPrompt, QuestionSubmission } from '../../orchestrator/models/user-question.model.js';


type NoticeLevel = Extract<ConversationEntry, { type: 'notice' }>['level'];
export type UserMessageEntry = Extract<ConversationEntry, { type: 'user_message' }>;
export type QuestionAnswerRecord = NonNullable<Extract<ConversationEntry, { type: 'question' }>['answer']>;

/** Builds the entries a conversation records; it owns the clock and the random ids, so the same inputs make different entries. */
@Injectable()
export class ConversationEntryService {
  userMessage(text: string, attachments: readonly Attachment[] = []): UserMessageEntry {
    return {
      id: randomUUID(),
      ...this.stamp(),
      type: 'user_message',
      text,
      ...(attachments.length > 0 && { attachments: [...attachments] }),
    };
  }

  /** A notice the server wrote carries its code and parameters, so the web app shows it in its own language. */
  notice(level: NoticeLevel, message: string | CodedText<MessageCode>): ConversationEntry {
    const coded = typeof message === 'string' ? { text: message } : { text: message.text, code: message.code, ...(message.params && { params: message.params }) };
    return { id: randomUUID(), ...this.stamp(), type: 'notice', level, ...coded };
  }

  /** Keyed by the question, so concurrent history requests closing it record a single notice. */
  abandonedQuestionNotice(questionId: string): ConversationEntry {
    return {
      ...this.notice('warning', messageOf('notice.questionClosed')),
      id: `question-abandoned:${questionId}`,
    };
  }

  interim(text: string): ConversationEntry {
    return { id: randomUUID(), ...this.stamp(), type: 'interim', text };
  }

  /** Steering and cancellation markers have no entry; empty thoughts are skipped. */
  activity(activity: TurnActivity, role: string, turnId: string): ConversationEntry | null {
    if (activity.kind === 'thought') {
      if (!activity.removed && !activity.text.trim()) {
        return null;
      }
      return {
        id: `thought:${turnId}:${role}:${activity.id}`,
        ...this.stamp(),
        type: 'thought',
        text: activity.text,
        ...(activity.removed ? { removed: true } : {}),
        role,
      };
    }
    if (activity.kind === 'tool') {
      return {
        id: `tool:${turnId}:${role}:${activity.toolCallId}`,
        ...this.stamp(),
        type: 'tool',
        title: activity.title,
        status: activity.status,
        ...(activity.result !== undefined ? { result: activity.result } : {}),
        ...(activity.details !== undefined ? { details: activity.details } : {}),
        role,
      };
    }
    if (activity.kind === 'skill') {
      return {
        id: `skill:${turnId}:${role}:${activity.id}`,
        ...this.stamp(),
        type: 'skill',
        role,
        action: activity.action,
        names: [...activity.names],
        status: activity.status,
        ...(activity.created !== undefined ? { created: activity.created } : {}),
        ...(activity.error !== undefined ? { error: activity.error } : {}),
      };
    }
    return null;
  }

  delegation(event: DelegationEvent): ConversationEntry {
    const base = {
      id: `delegation:${event.delegationId}:${event.phase === 'steered' ? `steered:${randomUUID()}` : event.phase}`,
      delegationId: event.delegationId,
      ...this.stamp(),
      type: 'delegation' as const,
      phase: event.phase,
      round: event.round,
      role: event.role,
      roleName: event.roleName,
      ...(event.projectName ? { projectName: event.projectName } : {}),
      ...(event.artifactId ? { artifactId: event.artifactId } : {}),
      summary: event.summary,
      prompt: event.taskSpec,
    };
    if (event.phase === 'started' || event.phase === 'steered') {
      return base;
    }
    if (event.phase === 'failed') {
      return { ...base, errorMessage: event.errorMessage, ...(event.errorCode && { errorCode: event.errorCode }), ...(event.errorParams && { errorParams: event.errorParams }), durationMs: event.durationMs };
    }
    if (event.phase === 'cancelled') {
      return { ...base, durationMs: event.durationMs };
    }
    return {
      ...base,
      response: event.response,
      agentInfo: { ...event.agentInfo },
      durationMs: event.durationMs,
    };
  }

  question(prompt: QuestionPrompt): ConversationEntry {
    const { asker, question } = prompt;
    return {
      id: randomUUID(),
      ...this.stamp(),
      type: 'question',
      askerRole: asker.role,
      askerRoleName: asker.roleName,
      ...(asker.projectName ? { projectName: asker.projectName } : {}),
      text: question.text,
      ...(question.rationale ? { rationale: question.rationale } : {}),
      options: [...question.options],
      ...(question.recommendedIndex ? { recommendedIndex: question.recommendedIndex } : {}),
      ...(prompt.timeout ? { timeout: { ...prompt.timeout } } : {}),
      number: prompt.number,
      total: prompt.total,
      closed: false,
      ...(prompt.message ? { message: prompt.message } : {}),
    };
  }

  /** What a question card shows once the question is closed with this answer. */
  questionAnswer({ answer, optionNumber, timedOut }: AnsweredQuestion, attachments: readonly Attachment[] = []): QuestionAnswerRecord {
    return {
      text: answer,
      ...(optionNumber !== undefined && { optionNumber }),
      ...(timedOut && { assumed: true }),
      ...(attachments.length > 0 && { attachments: [...attachments] }),
    };
  }

  retry({ roleName, errorMessage, errorCode, errorParams, attempt, timeout }: RetryPrompt): ConversationEntry {
    return {
      id: randomUUID(),
      ...this.stamp(),
      type: 'retry',
      roleName,
      errorMessage,
      ...(errorCode && { errorCode }),
      ...(errorParams && { errorParams }),
      attempt,
      timeout: { ...timeout },
      closed: false,
    };
  }

  /** A message that joined a running turn has no response of its own: that turn's response answers it. */
  agentResponse(result: TurnResult & { readonly status: Exclude<TurnStatus, 'steered'> }): ConversationEntry {
    return {
      id: randomUUID(),
      ...this.stamp(),
      type: 'agent_response',
      status: result.status,
      response: result.response,
      ...(result.errorMessage ? { errorMessage: result.errorMessage } : {}),
      ...(result.errorCode ? { errorCode: result.errorCode } : {}),
      ...(result.errorParams ? { errorParams: result.errorParams } : {}),
      ...(result.agentInfo ? { agentInfo: { ...result.agentInfo } } : {}),
    };
  }

  private answersSentNotice(asker: QuestionAsker): ConversationEntry {
    return this.notice('info', asker.projectName
      ? messageOf('notice.answersSentProject', { roleName: asker.roleName, project: asker.projectName })
      : messageOf('notice.answersSent', { roleName: asker.roleName }));
  }

  /** Entries that follow an answer to a question: a retry notice, or the confirmation and the next agent's round. */
  submission(submission: Exclude<QuestionSubmission, { kind: 'closed' }>): ConversationEntry[] {
    switch (submission.kind) {
      case 'recorded':
        return [];
      case 'invalid':
        return [this.notice('warning', messageOf('notice.invalidOption', { max: submission.prompt.question.options.length }))];
      case 'answered':
        return [this.answersSentNotice(submission.asker), ...(submission.next ?? []).map(prompt => this.question(prompt))];
    }
  }

  private stamp(): { at: string } {
    return { at: new Date().toISOString() };
  }
}
