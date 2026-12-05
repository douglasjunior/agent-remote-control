import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';

import { PromptCancelledError } from '../../agent/ports/agent.port.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import type { QuestionAsker, UserQuestion } from '../models/user-question.model.js';
import { questionListener } from '../testing/question-listener.fixture.js';

import { QuestionTimeoutConfigService } from './question-timeout-config.service.js';
import { UserQuestionQueueService } from './user-question-queue.service.js';


const OWNER: QuestionAsker = { role: 'PRODUCT_OWNER', roleName: 'Product Owner', projectName: null };
const LEAD: QuestionAsker = { role: 'TECH_LEAD', roleName: 'Tech Lead', projectName: 'my-app' };
const CHOICE: UserQuestion = { text: 'Who approves?', rationale: 'Defines the flow.', options: ['Manager', 'Finance'] };
const OPEN: UserQuestion = { text: 'What is the limit?', options: [] };

describe('UserQuestionQueueService', () => {
  let queue: UserQuestionQueueService;
  let timeoutMs: number;

  beforeEach(() => {
    timeoutMs = 0;
    queue = new UserQuestionQueueService(new QuestionTimeoutConfigService(new StubRuntimeSettings(() => ({ QUESTION_TIMEOUT_MS: timeoutMs }))));
  });

  it('should open every question of the round at once, with the agent message on the first', () => {
    const notify = rs.fn();

    void queue.ask('conv-1', OWNER, 'I understood X.', [CHOICE, OPEN], questionListener({ asked: notify }));

    const prompts = [
      { asker: OWNER, question: CHOICE, number: 1, total: 2, message: 'I understood X.', waitingAskers: 0 },
      { asker: OWNER, question: OPEN, number: 2, total: 2, waitingAskers: 0 },
    ];
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(prompts);
    expect(queue.open('conv-1')).toEqual(prompts);
    expect(queue.hasPending('conv-1')).toBe(true);
    expect(queue.isWaiting('conv-1', 'PRODUCT_OWNER', null)).toBe(true);
    expect(queue.isWaiting('conv-1', 'PRODUCT_OWNER', 'my-app')).toBe(false);
  });

  it('should leave the message out when the agent wrote none', () => {
    void queue.ask('conv-1', OWNER, '', [OPEN], questionListener());

    expect(queue.open('conv-1')).toEqual([{ asker: OWNER, question: OPEN, number: 1, total: 1, waitingAskers: 0 }]);
  });

  it('should take the answers in any order and resolve with them in the order of the questions once the round is complete', async () => {
    const answers = queue.ask('conv-1', OWNER, 'Message', [CHOICE, OPEN, CHOICE], questionListener());

    expect(queue.submit('conv-1', { kind: 'text', text: 'Only the director' }, 3)).toEqual({
      kind: 'recorded',
      answered: { question: CHOICE, number: 3, answer: 'Only the director' },
      remaining: [
        { asker: OWNER, question: CHOICE, number: 1, total: 3, message: 'Message', waitingAskers: 0 },
        { asker: OWNER, question: OPEN, number: 2, total: 3, waitingAskers: 0 },
      ],
    });
    expect(queue.submit('conv-1', { kind: 'text', text: '42' }, 2)).toMatchObject({ kind: 'recorded', remaining: [{ number: 1 }] });
    expect(queue.submit('conv-1', { kind: 'option', optionIndex: 2 }, 1)).toEqual({
      kind: 'answered',
      asker: OWNER,
      answered: { question: CHOICE, number: 1, answer: 'Finance', optionNumber: 2 },
    });

    await expect(answers).resolves.toEqual([
      { question: CHOICE, number: 1, answer: 'Finance', optionNumber: 2 },
      { question: OPEN, number: 2, answer: '42' },
      { question: CHOICE, number: 3, answer: 'Only the director' },
    ]);
    expect(queue.hasPending('conv-1')).toBe(false);
    expect(queue.open('conv-1')).toEqual([]);
  });

  it('should answer the first open question when no number is given', () => {
    void queue.ask('conv-1', OWNER, '', [CHOICE, OPEN, CHOICE], questionListener());
    queue.submit('conv-1', { kind: 'text', text: 'b' }, 1);

    expect(queue.submit('conv-1', { kind: 'text', text: 'c' })).toMatchObject({ kind: 'recorded', answered: { number: 2 } });
  });

  it('should keep the agent from hearing anything until the round is complete', () => {
    const resolved = rs.fn();
    void queue.ask('conv-1', OWNER, '', [CHOICE, OPEN], questionListener()).then(resolved);

    queue.submit('conv-1', { kind: 'option', optionIndex: 1 }, 2);

    expect(resolved).not.toHaveBeenCalled();
  });

  it('should report each answer that leaves questions open so they can be kept', () => {
    const answersChanged = rs.fn();
    void queue.ask('conv-1', OWNER, '', [CHOICE, OPEN], questionListener({ answersChanged }));

    queue.submit('conv-1', { kind: 'text', text: '42' }, 2);

    expect(answersChanged).toHaveBeenCalledWith([{ question: OPEN, number: 2, answer: '42' }]);
  });

  it('should refuse an answer to a question that is answered already or not in the round', () => {
    void queue.ask('conv-1', OWNER, '', [CHOICE, OPEN], questionListener());
    queue.submit('conv-1', { kind: 'option', optionIndex: 1 }, 1);

    expect(queue.submit('conv-1', { kind: 'option', optionIndex: 2 }, 1)).toEqual({ kind: 'closed' });
    expect(queue.submit('conv-1', { kind: 'text', text: 'x' }, 3)).toEqual({ kind: 'closed' });
    expect(queue.submit('conv-1', { kind: 'text', text: 'x' }, 0)).toEqual({ kind: 'closed' });
    expect(queue.open('conv-1')).toHaveLength(1);
  });

  it('should repeat the question when the option is out of range or the answer is empty', () => {
    void queue.ask('conv-1', OWNER, '', [CHOICE], questionListener());

    expect(queue.submit('conv-1', { kind: 'option', optionIndex: 3 })).toEqual({
      kind: 'invalid',
      prompt: { asker: OWNER, question: CHOICE, number: 1, total: 1, waitingAskers: 0 },
    });
    expect(queue.submit('conv-1', { kind: 'option', optionIndex: 0 })).toMatchObject({ kind: 'invalid' });
    expect(queue.submit('conv-1', { kind: 'text', text: '   ' })).toMatchObject({ kind: 'invalid' });
    expect(queue.open('conv-1')).toHaveLength(1);
  });

  it('should keep attached files with the answer, and take files alone as an answer', async () => {
    const file = { name: 'flow.png', path: '/tmp/flow.png', contentType: 'image/png', size: 10 };
    const answers = queue.ask('conv-1', OWNER, '', [CHOICE, OPEN], questionListener());

    queue.submit('conv-1', { kind: 'option', optionIndex: 1, attachments: [file] });
    queue.submit('conv-1', { kind: 'text', text: ' ', attachments: [file] });

    await expect(answers).resolves.toEqual([
      { question: CHOICE, number: 1, answer: 'Manager', optionNumber: 1, attachments: [file] },
      { question: OPEN, number: 2, answer: '', attachments: [file] },
    ]);
  });

  it('should return nothing when the conversation has no question waiting', () => {
    expect(queue.submit('conv-1', { kind: 'option', optionIndex: 1 })).toBeUndefined();
  });

  it('should queue agents in the order they asked and open the next round with the last answer of the one before', async () => {
    const ownerNotify = rs.fn();
    const leadNotify = rs.fn();
    const ownerAnswers = queue.ask('conv-1', OWNER, '', [OPEN], questionListener({ asked: ownerNotify }));
    const leadAnswers = queue.ask('conv-1', LEAD, 'Lead message', [CHOICE, OPEN], questionListener({ asked: leadNotify }));

    expect(queue.open('conv-1')).toMatchObject([{ asker: OWNER, waitingAskers: 1 }]);
    expect(queue.submit('conv-1', { kind: 'text', text: 'R$ 500' })).toEqual({
      kind: 'answered',
      asker: OWNER,
      answered: { question: OPEN, number: 1, answer: 'R$ 500' },
      next: [
        { asker: LEAD, question: CHOICE, number: 1, total: 2, message: 'Lead message', waitingAskers: 0 },
        { asker: LEAD, question: OPEN, number: 2, total: 2, waitingAskers: 0 },
      ],
    });
    await expect(ownerAnswers).resolves.toEqual([{ question: OPEN, number: 1, answer: 'R$ 500' }]);

    queue.submit('conv-1', { kind: 'option', optionIndex: 1 }, 1);
    queue.submit('conv-1', { kind: 'text', text: '1' }, 2);
    await expect(leadAnswers).resolves.toEqual([
      { question: CHOICE, number: 1, answer: 'Manager', optionNumber: 1 },
      { question: OPEN, number: 2, answer: '1' },
    ]);
    expect(ownerNotify).toHaveBeenCalledTimes(1);
    expect(leadNotify).not.toHaveBeenCalled();
  });

  it('should keep the queues of different conversations apart', () => {
    void queue.ask('conv-1', OWNER, '', [OPEN], questionListener());

    expect(queue.hasPending('conv-2')).toBe(false);
    expect(queue.open('conv-2')).toEqual([]);
  });

  it('should reject every waiting agent and empty the queue when cancelled', async () => {
    const first = queue.ask('conv-1', OWNER, '', [OPEN], questionListener());
    const second = queue.ask('conv-1', LEAD, '', [CHOICE], questionListener());

    expect(queue.cancel('conv-1')).toBe(true);

    await expect(first).rejects.toBeInstanceOf(PromptCancelledError);
    await expect(second).rejects.toBeInstanceOf(PromptCancelledError);
    expect(queue.hasPending('conv-1')).toBe(false);
    expect(queue.cancel('conv-1')).toBe(false);
  });

  it('should discard the request of a replaced agent and show the next one when it was on screen', async () => {
    const leadNotify = rs.fn();
    const owner = queue.ask('conv-1', OWNER, '', [OPEN], questionListener());
    void queue.ask('conv-1', LEAD, '', [CHOICE], questionListener({ asked: leadNotify }));

    queue.discard('conv-1', 'PRODUCT_OWNER', null);

    await expect(owner).rejects.toBeInstanceOf(PromptCancelledError);
    expect(leadNotify).toHaveBeenCalledWith([{ asker: LEAD, question: CHOICE, number: 1, total: 1, waitingAskers: 0 }]);
  });

  it('should tell the agents of one role that work on different tasks apart', async () => {
    const first: QuestionAsker = { role: 'DEVELOPER', roleName: 'Developer', projectName: 'my-app', artifactId: 'T-1' };
    const second: QuestionAsker = { ...first, artifactId: 'T-2' };
    const rejected = rs.fn();
    const discarded = rs.fn();
    void queue.ask('conv-1', first, '', [OPEN], questionListener()).catch(rejected);
    void queue.ask('conv-1', second, '', [OPEN], questionListener()).catch(discarded);

    expect(queue.isWaiting('conv-1', 'DEVELOPER', 'my-app', 'T-2')).toBe(true);
    expect(queue.isWaiting('conv-1', 'DEVELOPER', 'my-app', 'T-3')).toBe(false);
    expect(queue.isWaiting('conv-1', 'DEVELOPER', 'my-app', null)).toBe(false);
    expect(queue.isWaiting('conv-1', 'DEVELOPER', 'my-app')).toBe(true);

    queue.discard('conv-1', 'DEVELOPER', 'my-app', 'T-2');

    expect(queue.isWaiting('conv-1', 'DEVELOPER', 'my-app', 'T-2')).toBe(false);
    expect(queue.isWaiting('conv-1', 'DEVELOPER', 'my-app', 'T-1')).toBe(true);
    expect(rejected).not.toHaveBeenCalled();
    await rs.waitFor(() => expect(discarded).toHaveBeenCalledTimes(1));
  });

  it('should match an asker restored without its task whichever task the caller names', () => {
    void queue.ask('conv-1', LEAD, '', [OPEN], questionListener());

    expect(queue.isWaiting('conv-1', 'TECH_LEAD', 'my-app', 'T-1')).toBe(true);
  });

  it('should discard a request waiting behind another without showing anything', async () => {
    const ownerNotify = rs.fn();
    void queue.ask('conv-1', OWNER, '', [OPEN], questionListener({ asked: ownerNotify }));
    const lead = queue.ask('conv-1', LEAD, '', [CHOICE], questionListener());

    queue.discard('conv-1', 'TECH_LEAD', 'my-app');

    await expect(lead).rejects.toBeInstanceOf(PromptCancelledError);
    expect(ownerNotify).toHaveBeenCalledTimes(1);
    expect(queue.open('conv-1')).toMatchObject([{ asker: OWNER, waitingAskers: 0 }]);
  });

  it('should end the queue when the last request is discarded and ignore agents that are not waiting', () => {
    void queue.ask('conv-1', OWNER, '', [OPEN], questionListener()).catch(() => undefined);

    queue.discard('conv-1', 'TECH_LEAD', 'my-app');
    queue.discard('conv-2', 'PRODUCT_OWNER', null);
    expect(queue.hasPending('conv-1')).toBe(true);

    queue.discard('conv-1', 'PRODUCT_OWNER', null);
    expect(queue.hasPending('conv-1')).toBe(false);
  });

  describe('timeout', () => {
    const RECOMMENDED: UserQuestion = { text: 'Which database?', options: ['SQLite', 'Postgres'], recommendedIndex: 2 };

    beforeEach(() => {
      rs.useFakeTimers();
      rs.setSystemTime(1_000_000);
      timeoutMs = 60_000;
    });

    afterEach(() => {
      rs.useRealTimers();
    });

    it('should expose the one time at which the round times out, on every question', () => {
      void queue.ask('conv-1', OWNER, '', [RECOMMENDED, OPEN], questionListener());

      expect(queue.open('conv-1')).toMatchObject([
        { timeout: { expiresAt: 1_060_000, durationMs: 60_000 } },
        { timeout: { expiresAt: 1_060_000, durationMs: 60_000 } },
      ]);
    });

    it('should answer every open question once the timeout passes and report them together', async () => {
      const timedOut = rs.fn();
      const answers = queue.ask('conv-1', OWNER, '', [RECOMMENDED, OPEN], questionListener({ timedOut }));

      rs.advanceTimersByTime(60_000);

      const assumed = [
        { question: RECOMMENDED, number: 1, answer: 'Postgres', optionNumber: 2, timedOut: true },
        { question: OPEN, number: 2, answer: '', timedOut: true },
      ];
      await expect(answers).resolves.toEqual(assumed);
      expect(timedOut).toHaveBeenCalledTimes(1);
      expect(timedOut).toHaveBeenCalledWith({ asker: OWNER, answered: assumed, timeoutMs: 60_000 });
      expect(queue.hasPending('conv-1')).toBe(false);
    });

    it('should assume only what is still open, keeping the answers the user gave', async () => {
      const timedOut = rs.fn();
      const answers = queue.ask('conv-1', OWNER, '', [OPEN, RECOMMENDED, CHOICE], questionListener({ timedOut }));
      queue.submit('conv-1', { kind: 'text', text: '42' }, 3);

      rs.advanceTimersByTime(60_000);

      await expect(answers).resolves.toEqual([
        { question: OPEN, number: 1, answer: '', timedOut: true },
        { question: RECOMMENDED, number: 2, answer: 'Postgres', optionNumber: 2, timedOut: true },
        { question: CHOICE, number: 3, answer: '42' },
      ]);
      expect(timedOut).toHaveBeenCalledWith(expect.objectContaining({ answered: [expect.objectContaining({ number: 1 }), expect.objectContaining({ number: 2 })] }));
    });

    it('should not restart the countdown when the user answers a question of the round', () => {
      void queue.ask('conv-1', OWNER, '', [RECOMMENDED, OPEN], questionListener());
      rs.advanceTimersByTime(30_000);

      queue.submit('conv-1', { kind: 'option', optionIndex: 1 }, 1);

      expect(queue.open('conv-1')).toMatchObject([{ number: 2, timeout: { expiresAt: 1_060_000, durationMs: 60_000 } }]);
    });

    it('should hand the countdown to the next request when the first one times out and report its round', () => {
      const leadTimedOut = rs.fn();
      const timedOut = rs.fn();
      void queue.ask('conv-1', OWNER, '', [RECOMMENDED], questionListener({ timedOut }));
      void queue.ask('conv-1', LEAD, '', [RECOMMENDED], questionListener({ timedOut: leadTimedOut }));

      rs.advanceTimersByTime(60_000);
      expect(timedOut).toHaveBeenCalledWith(expect.objectContaining({
        next: [{ asker: LEAD, question: RECOMMENDED, number: 1, total: 1, waitingAskers: 0, timeout: { expiresAt: 1_120_000, durationMs: 60_000 } }],
      }));
      expect(queue.open('conv-1')).toMatchObject([{ asker: LEAD, timeout: { expiresAt: 1_120_000, durationMs: 60_000 } }]);

      rs.advanceTimersByTime(60_000);
      expect(leadTimedOut).toHaveBeenCalledWith(expect.not.objectContaining({ next: expect.anything() }));
    });

    it('should stop the countdown when the round is answered', async () => {
      const timedOut = rs.fn();
      const answers = queue.ask('conv-1', OWNER, '', [RECOMMENDED], questionListener({ timedOut }));

      queue.submit('conv-1', { kind: 'option', optionIndex: 1 });
      rs.advanceTimersByTime(120_000);

      await expect(answers).resolves.toEqual([{ question: RECOMMENDED, number: 1, answer: 'SQLite', optionNumber: 1 }]);
      expect(timedOut).not.toHaveBeenCalled();
    });

    it('should keep the countdown after an invalid answer', () => {
      void queue.ask('conv-1', OWNER, '', [RECOMMENDED], questionListener());

      queue.submit('conv-1', { kind: 'option', optionIndex: 9 });

      expect(queue.open('conv-1')).toMatchObject([{ timeout: { expiresAt: 1_060_000, durationMs: 60_000 } }]);
    });

    it('should stop the countdown of a cancelled or discarded request', async () => {
      const timedOut = rs.fn();
      const cancelled = queue.ask('conv-1', OWNER, '', [RECOMMENDED], questionListener({ timedOut }));
      const discarded = queue.ask('conv-2', LEAD, '', [RECOMMENDED], questionListener({ timedOut }));

      queue.cancel('conv-1');
      queue.discard('conv-2', 'TECH_LEAD', 'my-app');
      rs.advanceTimersByTime(120_000);

      await expect(cancelled).rejects.toBeInstanceOf(PromptCancelledError);
      await expect(discarded).rejects.toBeInstanceOf(PromptCancelledError);
      expect(timedOut).not.toHaveBeenCalled();
    });

    it('should time out a request restored after a restart, with the answers its work is waiting for', () => {
      const heard = rs.fn();
      queue.onRestoredTimedOut(heard);
      const kept = { question: OPEN, number: 1, answer: '42' };
      queue.restore('conv-1', 'work-1', OWNER, { message: '', questions: [OPEN, RECOMMENDED], answers: [kept] }, rs.fn());
      expect(queue.open('conv-1')).toMatchObject([{ timeout: { durationMs: 60_000 } }]);

      rs.advanceTimersByTime(60_000);

      const assumed = { question: RECOMMENDED, number: 2, answer: 'Postgres', optionNumber: 2, timedOut: true };
      expect(heard).toHaveBeenCalledWith('conv-1', {
        asker: OWNER,
        answered: [assumed],
        timeoutMs: 60_000,
        restoredWork: { workId: 'work-1', answers: [kept, assumed] },
      });
      expect(queue.hasPending('conv-1')).toBe(false);
    });

    it('should start the countdown of a restored request when the round before it ends', () => {
      void queue.ask('conv-1', LEAD, '', [RECOMMENDED], questionListener());
      queue.restore('conv-1', 'work-1', OWNER, { message: '', questions: [RECOMMENDED], answers: [] }, rs.fn());
      expect(queue.open('conv-1')).toMatchObject([{ asker: LEAD }]);

      queue.submit('conv-1', { kind: 'option', optionIndex: 1 });

      expect(queue.open('conv-1')).toMatchObject([{ asker: OWNER, timeout: { durationMs: 60_000 } }]);
    });

    it('should stop telling a listener about restored rounds once it is removed', () => {
      const heard = rs.fn();
      queue.onRestoredTimedOut(heard)();
      queue.restore('conv-1', 'work-1', OWNER, { message: '', questions: [RECOMMENDED], answers: [] }, rs.fn());

      rs.advanceTimersByTime(60_000);

      expect(heard).not.toHaveBeenCalled();
    });

    it('should open only the questions a restored request has left, and hand its answers over once complete', () => {
      const answersChanged = rs.fn();
      const kept = { question: OPEN, number: 1, answer: '42' };
      queue.restore('conv-1', 'work-1', OWNER, { message: 'Hi', questions: [OPEN, RECOMMENDED], answers: [kept] }, answersChanged);

      expect(queue.open('conv-1')).toMatchObject([{ asker: OWNER, question: RECOMMENDED, number: 2, total: 2, waitingAskers: 0 }]);
      expect(queue.submit('conv-1', { kind: 'option', optionIndex: 1 })).toMatchObject({
        kind: 'answered',
        restoredWork: { workId: 'work-1', answers: [kept, { question: RECOMMENDED, number: 2, answer: 'SQLite', optionNumber: 1 }] },
      });
    });

    it('should show a restored request after the round before it is answered', () => {
      void queue.ask('conv-1', LEAD, '', [RECOMMENDED], questionListener());
      queue.restore('conv-1', 'work-1', OWNER, { message: '', questions: [RECOMMENDED], answers: [] }, rs.fn());

      expect(queue.submit('conv-1', { kind: 'option', optionIndex: 1 })).toMatchObject({ kind: 'answered', asker: LEAD, next: [{ asker: OWNER }] });
      expect(queue.open('conv-1')).toMatchObject([{ asker: OWNER }]);
    });

    it('should never time out when the timeout is disabled', () => {
      timeoutMs = 0;
      void queue.ask('conv-1', OWNER, '', [RECOMMENDED], questionListener());

      rs.advanceTimersByTime(3_600_000);

      expect(queue.hasPending('conv-1')).toBe(true);
      expect(queue.open('conv-1')).toEqual([expect.not.objectContaining({ timeout: expect.anything() })]);
    });
  });
});
