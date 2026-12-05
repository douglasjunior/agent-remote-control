import type { AnsweredQuestion, QuestionPrompt } from '../../orchestrator/models/user-question.model.js';
import { ConversationEntryService } from '../services/conversation-entry.service.js';
import { WebConversationUploadsService } from '../services/web-conversation-uploads.service.js';
import { createWebHarness } from '../testing/web-harness.js';

import { AnswerConversationQuestionUseCase } from './answer-conversation-question.use-case.js';
import { ResumeConversationWorkUseCase } from './resume-conversation-work.use-case.js';


const asker = { role: 'DEVELOPER', roleName: 'Developer', projectName: null };
const prompt: QuestionPrompt = { asker, question: { text: 'Which?', options: ['a', 'b'] }, number: 1, total: 2, waitingAskers: 0 };
const second: QuestionPrompt = { asker, question: { text: 'Why?', options: [] }, number: 2, total: 2, waitingAskers: 0 };
const answered = (number: number, answer: string, optionNumber?: number): AnsweredQuestion => ({
  question: number === 1 ? prompt.question : second.question,
  number,
  answer,
  ...(optionNumber !== undefined && { optionNumber }),
});

function setup() {
  const harness = createWebHarness();
  harness.store.seed('web-1');
  const resumeWork = new ResumeConversationWorkUseCase(harness.agentTurn, harness.workspace, harness.events, harness.turns, new ConversationEntryService());
  const useCase = new AnswerConversationQuestionUseCase(
    harness.questions,
    harness.events,
    resumeWork,
    new WebConversationUploadsService(harness.workspace, harness.uploads),
    new ConversationEntryService(),
  );
  const openRound = async (...prompts: QuestionPrompt[]) => {
    const entries = prompts.map(item => new ConversationEntryService().question(item));
    for (const entry of entries) {
      await harness.events.publishEntry('web-1', entry);
    }
    harness.questions.prompts = prompts;
    return entries;
  };
  const history = () => harness.store.histories.get('web-1') ?? [];
  return { ...harness, useCase, openRound, history, types: () => history().map(entry => entry.type) };
}

describe('AnswerConversationQuestionUseCase', () => {
  it('should do nothing when no question is waiting', async () => {
    const { useCase, questions, types } = setup();

    await expect(useCase.execute('web-1', 'q-missing', { kind: 'option', optionIndex: 1 })).resolves.toBe(false);

    expect(questions.answers).toEqual([]);
    expect(types()).toEqual([]);
  });

  it('should refuse an answer for a question that is not open, leaving the open one untouched', async () => {
    const { useCase, openRound, questions, history } = setup();
    const [open] = await openRound(prompt);
    questions.submission = { kind: 'answered', asker, answered: answered(1, 'a', 1) };

    await expect(useCase.execute('web-1', 'q-stale', { kind: 'option', optionIndex: 1 })).resolves.toBe(false);

    expect(questions.answers).toEqual([]);
    expect(history()).toEqual([open]);
  });

  it('should answer the first open question when questionId is omitted by an older client', async () => {
    const { useCase, openRound, questions, types } = setup();
    await openRound(prompt);
    questions.submission = { kind: 'answered', asker, answered: answered(1, 'a', 1) };

    await expect(useCase.execute('web-1', undefined, { kind: 'option', optionIndex: 1 })).resolves.toBe(true);

    expect(questions.answers).toEqual([{ conversationId: 'web-1', answer: { kind: 'option', optionIndex: 1 } }]);
    expect(types()).toEqual(['question', 'notice']);
  });

  it('should refuse a second concurrent answer for the same question after the first closes it', async () => {
    const { useCase, openRound, questions, uploads } = setup();
    const [open] = await openRound(prompt);
    const file = { path: '.arc-uploads/web-1/shot.png', name: 'shot.png' };
    uploads.files.set(file.path, 10);
    questions.submission = { kind: 'answered', asker, answered: answered(1, 'first') };

    const first = useCase.execute('web-1', open!.id, { kind: 'text', text: 'first', attachments: [file] });
    const secondAnswer = useCase.execute('web-1', open!.id, { kind: 'text', text: 'second', attachments: [file] });

    await expect(first).resolves.toBe(true);
    await expect(secondAnswer).resolves.toBe(false);
    expect(questions.answers).toHaveLength(1);
    expect(questions.answers[0]?.answer).toMatchObject({ kind: 'text', text: 'first' });
  });

  it('should deliver the answers of a restored round, which no turn is waiting for', async () => {
    const { useCase, openRound, questions, agentTurn } = setup();
    const [open] = await openRound(prompt);
    const restoredWork = { workId: 'w', answers: [answered(1, 'a', 1)] };
    questions.submission = { kind: 'answered', asker, answered: answered(1, 'a', 1), restoredWork };

    await useCase.execute('web-1', open!.id, { kind: 'option', optionIndex: 1 });

    await rs.waitFor(() => expect(agentTurn.deliveredAnswers).toEqual([restoredWork]));
  });

  describe('a round of questions', () => {
    it('should answer the question of the card, whichever order the user takes, leaving the others open', async () => {
      const { useCase, openRound, questions, history, events } = setup();
      const [first, last] = await openRound(prompt, second);
      questions.submission = { kind: 'recorded', answered: answered(2, 'because', undefined), remaining: [prompt] };

      await expect(useCase.execute('web-1', last!.id, { kind: 'text', text: 'because' })).resolves.toBe(true);

      expect(questions.answers).toEqual([{ conversationId: 'web-1', answer: { kind: 'text', text: 'because' }, number: 2 }]);
      expect(history()).toEqual([first, { ...last, closed: true, answer: { text: 'because' } }]);
      expect(events.openQuestionEntries('web-1')).toEqual([first]);
    });

    it('should keep the chosen option on the closed card', async () => {
      const { useCase, openRound, questions, history } = setup();
      const [first] = await openRound(prompt, second);
      questions.submission = { kind: 'recorded', answered: answered(1, 'b', 2), remaining: [second] };

      await useCase.execute('web-1', first!.id, { kind: 'option', optionIndex: 2 });

      expect(history()[0]).toMatchObject({ closed: true, answer: { text: 'b', optionNumber: 2 } });
    });

    it('should confirm the answers once the last question is answered and show the next agent\'s round', async () => {
      const { useCase, openRound, questions, types, history } = setup();
      const [first] = await openRound(prompt);
      questions.submission = { kind: 'answered', asker, answered: answered(1, 'a', 1), next: [second] };

      await useCase.execute('web-1', first!.id, { kind: 'option', optionIndex: 1 });

      expect(types()).toEqual(['question', 'notice', 'question']);
      expect(history()[0]).toMatchObject({ closed: true });
      expect(history()[2]).toMatchObject({ text: 'Why?', closed: false });
    });

    it('should reject an answer to a question the queue no longer has open, without closing the card', async () => {
      const { useCase, openRound, questions, history } = setup();
      const [first] = await openRound(prompt);
      questions.submission = { kind: 'closed' };

      await expect(useCase.execute('web-1', first!.id, { kind: 'option', optionIndex: 1 })).resolves.toBe(false);

      expect(history()).toEqual([first]);
    });

    it('should warn about an invalid option and keep the card open', async () => {
      const { useCase, openRound, questions, types, history } = setup();
      const [first] = await openRound(prompt);
      questions.submission = { kind: 'invalid', prompt };

      await expect(useCase.execute('web-1', first!.id, { kind: 'option', optionIndex: 9 })).resolves.toBe(true);

      expect(types()).toEqual(['question', 'notice']);
      expect(history()[0]).toEqual(first);
    });

    it('should close every card of the round without an answer when no question is waiting', async () => {
      const { useCase, openRound, history } = setup();
      const [first, last] = await openRound(prompt, second);

      await expect(useCase.execute('web-1', first!.id, { kind: 'option', optionIndex: 1 })).resolves.toBe(false);

      expect(history().slice(0, 2)).toEqual([{ ...first, closed: true }, { ...last, closed: true }]);
      expect(history()[2]).toMatchObject({ id: `question-abandoned:${last!.id}`, type: 'notice', level: 'warning' });
    });
  });

  describe('with attachments', () => {
    const file = { path: '.arc-uploads/web-1/shot.png', name: 'shot.png' };

    it('should hand the uploaded files to the agent and keep them on the closed card', async () => {
      const { useCase, openRound, questions, history, uploads } = setup();
      const [open] = await openRound(prompt);
      uploads.files.set(file.path, 10);
      questions.submission = { kind: 'answered', asker, answered: answered(1, '') };

      await useCase.execute('web-1', open!.id, { kind: 'text', text: '', attachments: [file] });

      expect(questions.answers[0]?.answer).toMatchObject({ kind: 'text', text: '', attachments: [{ name: 'shot.png', contentType: 'image/png', size: 10 }] });
      expect(history()[0]).toMatchObject({ closed: true, answer: { text: '', attachments: [file] } });
    });

    it('should report a file that is not an upload of this conversation, without answering', async () => {
      const { useCase, openRound, questions, types } = setup();
      const [open] = await openRound(prompt);

      await expect(useCase.execute('web-1', open!.id, { kind: 'text', text: 'see', attachments: [file] })).resolves.toBe(true);

      expect(questions.answers).toEqual([]);
      expect(types()).toEqual(['question', 'notice']);
    });
  });
});
