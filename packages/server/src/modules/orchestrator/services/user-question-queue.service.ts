import { Injectable, Logger } from '@nestjs/common';

import { PromptCancelledError } from '../../agent/ports/agent.port.js';
import { Countdown } from '../models/countdown.model.js';
import type { OpenWorkQuestions } from '../models/open-work.model.js';
import type { QuestionListener, QuestionTimedOut } from '../models/question-event.model.js';
import type {
  AnsweredQuestion,
  QuestionAnswerInput,
  QuestionAsker,
  QuestionPrompt,
  QuestionSubmission,
  UserQuestion,
} from '../models/user-question.model.js';

import { QuestionTimeoutConfigService } from './question-timeout-config.service.js';


type QuestionRequest = {
  readonly asker: QuestionAsker;
  readonly message: string | undefined;
  readonly questions: readonly UserQuestion[];
  readonly answers: AnsweredQuestion[];
  readonly listener: QuestionListener;
  /** Present on a request restored after a restart, which has no turn waiting for its answers. */
  readonly restoredWorkId?: string;
  readonly resolve: (answers: readonly AnsweredQuestion[]) => void;
  readonly reject: (error: Error) => void;
  readonly countdown: Countdown;
};

/** Stands in for the callbacks of a restored request, which nothing waits on. */
function ignore(): undefined {
  return undefined;
}

/**
 * Questions agents ask the user. An agent asks a round of questions: the user sees every question of the round at
 * once, answers them in any order, and the agent receives all the answers together. Rounds of different agents wait
 * in the order they were asked, one open at a time, each with a single timeout. While a conversation has questions
 * waiting, every message the user sends there is an answer.
 */

@Injectable()
export class UserQuestionQueueService {
  private readonly logger = new Logger(UserQuestionQueueService.name);
  private readonly queues = new Map<string, QuestionRequest[]>();
  private readonly restoredTimeoutListeners = new Set<(conversationKey: string, timedOut: QuestionTimedOut) => void>();

  constructor(private readonly timeoutConfig: QuestionTimeoutConfigService) {}

  /**
   * Resolves once every question of this round is answered, in the order they were asked. `listener.asked` opens the
   * round when it reaches the head of the queue on its own; one reached by completing the previous round is opened
   * by that answer instead. A round the user leaves unanswered for `QUESTION_TIMEOUT_MS` has every open question
   * answered on their behalf and reported to `listener.timedOut`.
   */
  ask(
    conversationKey: string,
    asker: QuestionAsker,
    message: string | undefined,
    questions: readonly UserQuestion[],
    listener: QuestionListener,
  ): Promise<readonly AnsweredQuestion[]> {
    return new Promise((resolve, reject) => {
      const queue = this.queues.get(conversationKey) ?? [];
      queue.push({ asker, message, questions, answers: [], listener, resolve, reject, countdown: new Countdown() });
      this.queues.set(conversationKey, queue);
      this.logger.log(
        `[Questions Queued] Conversation=${conversationKey}, Role=${asker.role}, Questions=${questions.length}, Position=${queue.length}`,
      );
      if (queue.length === 1) {
        this.startTimer(conversationKey);
        this.notifyHead(conversationKey);
      }
    });
  }

  /**
   * Queues a request a restart left unanswered. Nothing waits on it: the answered submission carries the answers. Its
   * round has the same timeout as any other, started when it reaches the front, and a round that times out is reported
   * to the listeners of `onRestoredTimedOut` with the answers to deliver.
   */
  restore(
    conversationKey: string,
    workId: string,
    asker: QuestionAsker,
    { message, questions, answers }: OpenWorkQuestions,
    answersChanged: (answers: readonly AnsweredQuestion[]) => void,
  ): void {
    const queue = this.queues.get(conversationKey) ?? [];
    queue.push({ asker, message, questions, answers: [...answers], listener: { asked: ignore, timedOut: timedOut => this.restoredTimeoutListeners.forEach(listener => listener(conversationKey, timedOut)), answersChanged }, restoredWorkId: workId, resolve: ignore, reject: ignore, countdown: new Countdown() });
    this.queues.set(conversationKey, queue);
    this.logger.log(`[Questions Restored] Conversation=${conversationKey}, Role=${asker.role}, Questions=${questions.length}, Answered=${answers.length}`);
    if (queue.length === 1) {
      this.startTimer(conversationKey);
    }
  }

  /** `listener` hears every restored round that timed out; the returned function removes it. */
  onRestoredTimedOut(listener: (conversationKey: string, timedOut: QuestionTimedOut) => void): () => void {
    this.restoredTimeoutListeners.add(listener);
    return () => this.restoredTimeoutListeners.delete(listener);
  }

  /** The questions of the round at the head of the queue that are not answered yet. */
  open(conversationKey: string): readonly QuestionPrompt[] {
    const queue = this.queues.get(conversationKey);
    return queue?.[0] ? this.openPrompts(queue[0], queue.length - 1) : [];
  }

  hasPending(conversationKey: string): boolean {
    return (this.queues.get(conversationKey)?.length ?? 0) > 0;
  }

  /** `artifactId` tells apart the agents of one role that work on several tasks at once; left out, it matches any. */
  isWaiting(conversationKey: string, role: string, projectName: string | null, artifactId?: string | null): boolean {
    return (this.queues.get(conversationKey) ?? []).some(request => this.isAsker(request, role, projectName, artifactId));
  }

  /**
   * Answers the question of the open round with that 1-based `number`, or the first one still open when it is left
   * out. An option index picks an option of a question that has them; text is the user's own answer. Attached files
   * go with the answer either way, and are an answer on their own.
   */
  submit(conversationKey: string, input: QuestionAnswerInput, number?: number): QuestionSubmission | undefined {
    const queue = this.queues.get(conversationKey);
    const request = queue?.[0];
    if (!queue || !request) {
      return undefined;
    }

    const target = number ?? this.openNumbers(request)[0]!;
    const question = request.questions[target - 1];
    if (!question || this.isAnswered(request, target)) {
      return { kind: 'closed' };
    }
    const answer = this.readAnswer(question, target, input);
    if (!answer) {
      return { kind: 'invalid', prompt: this.buildPrompt(request, target, queue.length - 1) };
    }

    request.answers.push(answer);
    if (request.answers.length < request.questions.length) {
      request.listener.answersChanged?.([...request.answers]);
      return { kind: 'recorded', answered: answer, remaining: this.openPrompts(request, queue.length - 1) };
    }

    const completed = this.complete(conversationKey, queue, request);
    this.logger.log(`[Questions Answered] Conversation=${conversationKey}, Role=${request.asker.role}`);
    return {
      kind: 'answered',
      asker: request.asker,
      answered: answer,
      ...(completed.next.length > 0 ? { next: completed.next } : {}),
      ...(request.restoredWorkId ? { restoredWork: { workId: request.restoredWorkId, answers: completed.answers } } : {}),
    };
  }

  /** Rejects every waiting agent with a cancellation, so the turns waiting on them end as cancelled. */
  cancel(conversationKey: string): boolean {
    const queue = this.queues.get(conversationKey);
    if (!queue) {
      return false;
    }
    this.queues.delete(conversationKey);
    for (const request of queue) {
      this.stopTimer(request);
      request.reject(new PromptCancelledError());
    }
    this.logger.log(`[Questions Cancelled] Conversation=${conversationKey}, Requests=${queue.length}`);
    return true;
  }

  /** Drops the questions of an agent that is being replaced, rejecting its wait with a cancellation. */
  discard(conversationKey: string, role: string, projectName: string | null, artifactId?: string | null): void {
    const queue = this.queues.get(conversationKey);
    const index = queue?.findIndex(request => this.isAsker(request, role, projectName, artifactId)) ?? -1;
    if (!queue || index < 0) {
      return;
    }
    const [request] = queue.splice(index, 1);
    this.stopTimer(request!);
    this.cleanUp(conversationKey, queue);
    request!.reject(new PromptCancelledError());
    this.logger.log(`[Questions Discarded] Conversation=${conversationKey}, Role=${role}`);
    if (index === 0) {
      this.startTimer(conversationKey);
      this.notifyHead(conversationKey);
    }
  }

  /** Resolves the round with its answers in the order of the questions and opens the round of the next agent. */
  private complete(
    conversationKey: string,
    queue: QuestionRequest[],
    request: QuestionRequest,
  ): { readonly answers: readonly AnsweredQuestion[]; readonly next: readonly QuestionPrompt[] } {
    this.stopTimer(request);
    queue.shift();
    this.cleanUp(conversationKey, queue);
    const answers = request.answers.toSorted((first, second) => first.number - second.number);
    request.resolve(answers);
    this.startTimer(conversationKey);
    return { answers, next: this.open(conversationKey) };
  }

  /** Starts the one countdown of the round at the front, unless the timeout is disabled. */
  private startTimer(conversationKey: string): void {
    const request = this.queues.get(conversationKey)?.[0];
    const timeoutMs = this.timeoutConfig.getTimeoutMs();
    if (!request || timeoutMs <= 0) {
      return;
    }
    request.countdown.start(timeoutMs, () => this.expire(conversationKey, request, timeoutMs));
  }

  private stopTimer(request: QuestionRequest): void {
    request.countdown.stop();
  }

  /** The recommended option stands in for the user's answer to each open question; one without it is answered with nothing. */
  private expire(conversationKey: string, request: QuestionRequest, timeoutMs: number): void {
    const queue = this.queues.get(conversationKey)!;
    const answered = this.openNumbers(request).map(number => this.assume(request.questions[number - 1]!, number));
    this.logger.log(
      `[Questions Timed Out] Conversation=${conversationKey}, Role=${request.asker.role}, Assumed=${answered.length}`,
    );
    request.answers.push(...answered);
    const { answers, next } = this.complete(conversationKey, queue, request);
    request.listener.timedOut({
      asker: request.asker,
      answered,
      timeoutMs,
      ...(next.length > 0 && { next }),
      ...(request.restoredWorkId && { restoredWork: { workId: request.restoredWorkId, answers } }),
    });
  }

  private assume(question: UserQuestion, number: number): AnsweredQuestion {
    const recommended = question.recommendedIndex;
    return recommended
      ? { question, number, answer: question.options[recommended - 1]!, optionNumber: recommended, timedOut: true }
      : { question, number, answer: '', timedOut: true };
  }

  private notifyHead(conversationKey: string): void {
    const queue = this.queues.get(conversationKey);
    const head = queue?.[0];
    if (head) {
      head.listener.asked(this.openPrompts(head, queue.length - 1));
    }
  }

  private readAnswer(question: UserQuestion, number: number, input: QuestionAnswerInput): AnsweredQuestion | undefined {
    const attachments = input.attachments?.length ? { attachments: input.attachments } : {};
    if (input.kind === 'option') {
      const option = question.options[input.optionIndex - 1];
      return option ? { question, number, answer: option, optionNumber: input.optionIndex, ...attachments } : undefined;
    }
    const text = input.text.trim();
    return text || input.attachments?.length ? { question, number, answer: text, ...attachments } : undefined;
  }

  private isAnswered(request: QuestionRequest, number: number): boolean {
    return request.answers.some(answered => answered.number === number);
  }

  private openNumbers(request: QuestionRequest): readonly number[] {
    return request.questions.map((_, index) => index + 1).filter(number => !this.isAnswered(request, number));
  }

  private openPrompts(request: QuestionRequest, waitingAskers: number): readonly QuestionPrompt[] {
    return this.openNumbers(request).map(number => this.buildPrompt(request, number, waitingAskers));
  }

  private buildPrompt(request: QuestionRequest, number: number, waitingAskers: number): QuestionPrompt {
    return {
      asker: request.asker,
      question: request.questions[number - 1]!,
      number,
      total: request.questions.length,
      ...(number === 1 && request.message ? { message: request.message } : {}),
      waitingAskers,
      ...(request.countdown.deadline ? { timeout: request.countdown.deadline } : {}),
    };
  }

  private isAsker(request: QuestionRequest, role: string, projectName: string | null, artifactId?: string | null): boolean {
    const sameTask = artifactId === undefined || request.asker.artifactId === undefined || request.asker.artifactId === (artifactId ?? undefined);
    return request.asker.role === role && request.asker.projectName === projectName && sameTask;
  }

  private cleanUp(conversationKey: string, queue: readonly QuestionRequest[]): void {
    if (queue.length === 0) {
      this.queues.delete(conversationKey);
    }
  }
}
