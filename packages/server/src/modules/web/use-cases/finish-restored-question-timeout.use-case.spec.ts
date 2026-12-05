import type { AnsweredQuestion } from '../../orchestrator/models/user-question.model.js';
import { ConversationEntryService } from '../services/conversation-entry.service.js';
import { createWebHarness } from '../testing/web-harness.js';

import { FinishRestoredQuestionTimeoutUseCase } from './finish-restored-question-timeout.use-case.js';
import { ResumeConversationWorkUseCase } from './resume-conversation-work.use-case.js';


const asker = { role: 'DEVELOPER', roleName: 'Developer', projectName: null };
const question = { text: 'Which?', options: ['a', 'b'], recommendedIndex: 1 };
const assumed: AnsweredQuestion = { question, number: 1, answer: 'a', optionNumber: 1, timedOut: true };

function setup() {
  const harness = createWebHarness();
  harness.store.seed('web-1');
  const resumeWork = new ResumeConversationWorkUseCase(harness.agentTurn, harness.workspace, harness.events, harness.turns, new ConversationEntryService());
  const useCase = new FinishRestoredQuestionTimeoutUseCase(harness.questions, harness.turns, resumeWork);
  useCase.onModuleInit();
  return { ...harness, useCase };
}

describe('FinishRestoredQuestionTimeoutUseCase', () => {
  it('should close the cards, tell what was assumed and deliver the answers to the agent', async () => {
    const { questions, store, events, agentTurn } = setup();
    await events.publishEntry('web-1', new ConversationEntryService().question({ asker, question, number: 1, total: 1, waitingAskers: 0 }));
    const restoredWork = { workId: 'w', answers: [assumed] };

    for (const listener of questions.restoredTimeoutListeners) {
      await listener('web-1', { asker, answered: [assumed], timeoutMs: 300_000, restoredWork });
    }

    await rs.waitFor(() => expect(agentTurn.deliveredAnswers).toEqual([restoredWork]));
    const history = store.histories.get('web-1')!;
    expect(history.find(entry => entry.type === 'question')).toMatchObject({ closed: true, answer: { text: 'a', assumed: true } });
    expect(history.some(entry => entry.type === 'notice')).toBe(true);
  });

  it('should stop listening when the module is destroyed', () => {
    const { questions, useCase } = setup();

    useCase.onModuleDestroy();

    expect(questions.restoredTimeoutListeners.size).toBe(0);
  });
});
