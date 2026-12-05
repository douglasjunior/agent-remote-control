import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';

import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { questionListener } from '../testing/question-listener.fixture.js';

import { QuestionTimeoutConfigService } from './question-timeout-config.service.js';
import { UserQuestionQueueService } from './user-question-queue.service.js';
import { UserQuestionService } from './user-question.service.js';


const ASKER = { role: 'CEO', roleName: 'CEO', projectName: null };

describe('UserQuestionService', () => {
  let queue: UserQuestionQueueService;
  let service: UserQuestionService;

  beforeEach(() => {
    queue = new UserQuestionQueueService(new QuestionTimeoutConfigService(new StubRuntimeSettings(() => ({ QUESTION_TIMEOUT_MS: 0 }))));
    service = new UserQuestionService(queue);
  });

  afterEach(() => {
    rs.useRealTimers();
  });

  it('should report whether the conversation has questions waiting for the user', () => {
    expect(service.hasPendingQuestions('conv-1')).toBe(false);

    void queue.ask('conv-1', ASKER, '', [{ text: 'Which?', options: [] }], questionListener());

    expect(service.hasPendingQuestions('conv-1')).toBe(true);
  });

  it('should expose the open questions and take structured answers to each', async () => {
    const answers = queue.ask('conv-1', ASKER, '', [{ text: 'Which?', options: ['A', 'B'] }, { text: 'Why?', options: [] }], questionListener());

    expect(service.openQuestions('conv-1').map(({ question }) => question.text)).toEqual(['Which?', 'Why?']);
    expect(service.answerQuestion('conv-1', { kind: 'text', text: 'Because' }, 2)).toMatchObject({ kind: 'recorded' });
    expect(service.answerQuestion('conv-1', { kind: 'option', optionIndex: 2 })).toMatchObject({ kind: 'answered' });
    await expect(answers).resolves.toEqual([
      { question: { text: 'Which?', options: ['A', 'B'] }, number: 1, answer: 'B', optionNumber: 2 },
      { question: { text: 'Why?', options: [] }, number: 2, answer: 'Because' },
    ]);
  });

  it('should have nothing to answer without a question', () => {
    expect(service.openQuestions('conv-1')).toEqual([]);
    expect(service.answerQuestion('conv-1', { kind: 'text', text: 'x' })).toBeUndefined();
  });

  it('should let a channel hear the restored rounds that time out, until it stops listening', () => {
    rs.useFakeTimers();
    queue = new UserQuestionQueueService(new QuestionTimeoutConfigService(new StubRuntimeSettings(() => ({ QUESTION_TIMEOUT_MS: 1000 }))));
    service = new UserQuestionService(queue);
    const heard = rs.fn();
    const stop = service.onRestoredTimedOut(heard);
    queue.restore('conv-1', 'work-1', ASKER, { message: '', questions: [{ text: 'Which?', options: [] }], answers: [] }, rs.fn());

    rs.advanceTimersByTime(1000);
    stop();

    expect(heard).toHaveBeenCalledWith('conv-1', expect.objectContaining({ restoredWork: expect.objectContaining({ workId: 'work-1' }) }));
    expect(queue.hasPending('conv-1')).toBe(false);
  });
});
