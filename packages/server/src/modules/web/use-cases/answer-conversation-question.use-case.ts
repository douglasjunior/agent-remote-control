import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import { Inject, Injectable } from '@nestjs/common';

import type { TurnAttachment } from '../../orchestrator/models/turn-attachment.model.js';
import type { QuestionAnswerInput } from '../../orchestrator/models/user-question.model.js';
import { IUserQuestionPort } from '../../orchestrator/ports/user-question.port.js';
import { ConversationEntryService } from '../services/conversation-entry.service.js';
import { WebConversationEventsService } from '../services/web-conversation-events.service.js';
import { WebConversationUploadsService } from '../services/web-conversation-uploads.service.js';

import { ResumeConversationWorkUseCase } from './resume-conversation-work.use-case.js';


const INVALID_ATTACHMENT_NOTICE = 'An attached file is missing. Attach it again and resend the answer.';

type QuestionAnswer = Extract<ClientCommand, { type: 'question.answer' }>['answer'];

@Injectable()
export class AnswerConversationQuestionUseCase {
  constructor(
    @Inject(IUserQuestionPort) private readonly userQuestions: IUserQuestionPort,
    private readonly events: WebConversationEventsService,
    private readonly resumeWork: ResumeConversationWorkUseCase,
    private readonly uploads: WebConversationUploadsService,
    private readonly entries: ConversationEntryService,
  ) {}

  /**
   * Answers the question when `questionId` is still open (or the first open question when `questionId` is omitted by
   * an older client), returning false when it was already answered or closed. The other questions of the round stay
   * open until they are answered or the round times out. Re-checking after attachment resolution prevents two
   * concurrent commands for the same id from answering twice.
   */
  async execute(conversationId: string, questionId: string | undefined, answer: QuestionAnswer): Promise<boolean> {
    if (questionId !== undefined && !this.events.openQuestion(conversationId, questionId)) {
      return false;
    }
    const attachments = answer.kind === 'text' ? answer.attachments ?? [] : [];
    const files = await this.uploads.resolve(conversationId, attachments);
    if (!files) {
      await this.events.publishEntry(conversationId, this.entries.notice('error', INVALID_ATTACHMENT_NOTICE));
      return true;
    }
    const open = questionId === undefined ? undefined : this.events.openQuestion(conversationId, questionId);
    if (questionId !== undefined && !open) {
      return false;
    }
    const submission = this.userQuestions.answerQuestion(conversationId, this.toInput(answer, files), open?.number);
    if (!submission) {
      await this.events.closeUnanswerableQuestions(conversationId);
      return false;
    }
    if (submission.kind === 'closed') {
      return false;
    }
    if (submission.kind !== 'invalid') {
      await this.events.closeQuestion(conversationId, submission.answered.number, this.entries.questionAnswer(submission.answered, attachments));
    }
    for (const entry of this.entries.submission(submission)) {
      await this.events.publishEntry(conversationId, entry);
    }
    if (submission.kind === 'answered' && submission.restoredWork) {
      void this.resumeWork.deliverAnswers(conversationId, submission.restoredWork);
    }
    return true;
  }

  private toInput(answer: QuestionAnswer, files: readonly TurnAttachment[]): QuestionAnswerInput {
    return answer.kind === 'text'
      ? { kind: 'text', text: answer.text, ...(files.length > 0 && { attachments: files }) }
      : answer;
  }
}
