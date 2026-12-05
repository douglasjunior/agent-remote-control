import { conversationEntrySchema } from '@agent-remote-control/protocol/conversation-entry';

import type { QuestionPrompt } from '../../orchestrator/models/user-question.model.js';

import { ConversationEntryService } from './conversation-entry.service.js';


const agentInfo = { roleName: 'Developer', agentName: 'Codex', modelName: 'gpt', effortName: 'high' };
const asker = { role: 'DEVELOPER', roleName: 'Developer', projectName: 'app' };
const prompt: QuestionPrompt = {
  asker,
  question: { text: 'Which?', rationale: 'Because', options: ['a', 'b'] },
  number: 1,
  total: 2,
  message: 'Before asking',
  waitingAskers: 0,
};

const entries = new ConversationEntryService();
const valid = (entry: unknown) => conversationEntrySchema.safeParse(entry).success;

describe('ConversationEntryService', () => {
  it('should build user messages, notices and interim entries that satisfy the protocol', () => {
    expect(entries.userMessage('hi')).toMatchObject({ type: 'user_message', text: 'hi' });
    expect(entries.notice('warning', 'careful')).toMatchObject({ type: 'notice', level: 'warning' });
    expect(entries.interim('wip')).toMatchObject({ type: 'interim', text: 'wip' });
    for (const entry of [entries.userMessage('hi'), entries.notice('info', 'x'), entries.interim('y')]) {
      expect(valid(entry)).toBe(true);
    }
  });

  describe('activity', () => {
    it('should map a thought with a stable id', () => {
      const entry = entries.activity({ kind: 'thought', id: 't1', text: 'hmm' }, 'CEO', 'turn-1');

      expect(entry).toMatchObject({ id: 'thought:turn-1:CEO:t1', type: 'thought', text: 'hmm' });
      expect(entry).not.toHaveProperty('removed');
    });

    it('should give agents that number their thoughts alike different ids', () => {
      const first = entries.activity({ kind: 'thought', id: 'synthetic:0', text: 'a' }, 'CEO', 'turn-1');
      const second = entries.activity({ kind: 'thought', id: 'synthetic:0', text: 'b' }, 'GIT_OPS', 'turn-1');

      expect(first?.id).not.toBe(second?.id);
    });

    it('should give the same step of different turns different ids', () => {
      const thought = (turnId: string) => entries.activity({ kind: 'thought', id: 'synthetic:0', text: 'a' }, 'CEO', turnId);
      const tool = (turnId: string) => entries.activity({ kind: 'tool', toolCallId: 'c1', title: 'T', status: 'pending' }, 'CEO', turnId);

      expect(thought('turn-1')?.id).not.toBe(thought('turn-2')?.id);
      expect(tool('turn-1')?.id).not.toBe(tool('turn-2')?.id);
    });

    it('should give a step streamed again within its turn the same id', () => {
      const update = (text: string) => entries.activity({ kind: 'thought', id: 'synthetic:0', text }, 'CEO', 'turn-1');

      expect(update('a')?.id).toBe(update('ab')?.id);
    });

    it('should credit the step to the agent that produced it', () => {
      expect(entries.activity({ kind: 'thought', id: 't1', text: 'hmm' }, 'DEVELOPER', 'turn-1')).toMatchObject({ role: 'DEVELOPER' });
      expect(entries.activity({ kind: 'tool', toolCallId: 'c', title: 'T', status: 'pending' }, 'CODE_REVIEWER', 'turn-1')).toMatchObject({ role: 'CODE_REVIEWER' });
    });

    it('should keep a removed thought so clients can drop it', () => {
      expect(entries.activity({ kind: 'thought', id: 't1', text: '', removed: true }, 'CEO', 'turn-1')).toMatchObject({
        id: 'thought:turn-1:CEO:t1',
        removed: true,
      });
    });

    it('should skip an empty thought', () => {
      expect(entries.activity({ kind: 'thought', id: 't1', text: '  ' }, 'CEO', 'turn-1')).toBeNull();
    });

    it('should map tools with optional result and details', () => {
      const entry = entries.activity({
        kind: 'tool',
        toolCallId: 'call-1',
        title: 'Read',
        status: 'completed',
        result: 'ok',
        details: 'file.ts',
      }, 'CEO', 'turn-1');

      expect(entry).toMatchObject({ id: 'tool:turn-1:CEO:call-1', type: 'tool', status: 'completed', result: 'ok', details: 'file.ts' });
      expect(entries.activity({ kind: 'tool', toolCallId: 'c', title: 'T', status: 'pending' }, 'CEO', 'turn-1')).not.toHaveProperty('result');
    });

    it('should map a skill read or written by an agent', () => {
      expect(entries.activity({ kind: 'skill', id: 's1', action: 'read', names: ['api-testing'], status: 'completed' }, 'QA', 'turn-1')).toMatchObject({
        id: 'skill:turn-1:QA:s1', type: 'skill', role: 'QA', action: 'read', names: ['api-testing'], status: 'completed',
      });
      const written = entries.activity({ kind: 'skill', id: 's2', action: 'write', names: ['x'], status: 'completed', created: true }, 'CEO', 'turn-1');
      const failed = entries.activity({ kind: 'skill', id: 's3', action: 'write', names: ['x'], status: 'failed', error: 'No.' }, 'CEO', 'turn-1');
      expect(written).toMatchObject({ created: true });
      expect(written).not.toHaveProperty('error');
      expect(failed).toMatchObject({ status: 'failed', error: 'No.' });
      expect(failed).not.toHaveProperty('created');
    });

    it('should have no entry for a cancellation marker', () => {
      expect(entries.activity({ kind: 'cancelled', id: 'c' }, 'CEO', 'turn-1')).toBeNull();
    });
  });

  describe('delegation', () => {
    it('should map a failed delegation with the reason and duration', () => {
      const entry = entries.delegation({
        delegationId: 'dl-1',
        phase: 'failed',
        round: 2,
        role: 'DEVELOPER',
        roleName: 'Developer',
        taskSpec: 'Do the work', summary: 'Adding the login screen',
        errorMessage: 'boom',
        durationMs: 800,
      });

      expect(entry).toMatchObject({ id: 'delegation:dl-1:failed', delegationId: 'dl-1', phase: 'failed', errorMessage: 'boom', durationMs: 800 });
      expect(entry).not.toHaveProperty('response');
      expect(valid(entry)).toBe(true);
    });

    it('should map a cancelled delegation', () => {
      const entry = entries.delegation({ delegationId: 'dl-1', phase: 'cancelled', round: 2, role: 'DEVELOPER', roleName: 'Developer', taskSpec: 'Do the work', summary: 'Adding the login screen', durationMs: 5 });

      expect(entry).toMatchObject({ id: 'delegation:dl-1:cancelled', delegationId: 'dl-1', phase: 'cancelled', durationMs: 5 });
      expect(valid(entry)).toBe(true);
    });

    it('should map a started delegation', () => {
      const entry = entries.delegation({ delegationId: 'dl-1', phase: 'started', round: 2, role: 'DEVELOPER', roleName: 'Developer', projectName: 'app', artifactId: 'T-3', taskSpec: 'Do the work', summary: 'Adding the login screen' });

      expect(entry).toMatchObject({ id: 'delegation:dl-1:started', delegationId: 'dl-1', phase: 'started', projectName: 'app', artifactId: 'T-3', prompt: 'Do the work', summary: 'Adding the login screen' });
      expect(entry).not.toHaveProperty('response');
      expect(valid(entry)).toBe(true);
    });

    it('should map each new instruction of a running delegation to an entry of its own', () => {
      const steered = () => entries.delegation({ delegationId: 'dl-1', phase: 'steered', round: 3, role: 'DEVELOPER', roleName: 'Developer', taskSpec: 'Add tests too', summary: 'Adding the tests' });
      const [first, second] = [steered(), steered()];

      expect(first).toMatchObject({ phase: 'steered', delegationId: 'dl-1', prompt: 'Add tests too', summary: 'Adding the tests' });
      expect(first.id).toMatch(/^delegation:dl-1:steered:/);
      expect(second.id).not.toBe(first.id);
      expect(valid(first)).toBe(true);
    });

    it('should map a finished delegation with the response, agent info and duration', () => {
      const entry = entries.delegation({
        delegationId: 'dl-1',
        phase: 'finished',
        round: 2,
        role: 'DEVELOPER',
        roleName: 'Developer',
        taskSpec: 'Do the work', summary: 'Adding the login screen',
        response: 'done',
        agentInfo,
        durationMs: 1200,
      });

      expect(entry).toMatchObject({ id: 'delegation:dl-1:finished', delegationId: 'dl-1', response: 'done', agentInfo, durationMs: 1200 });
      expect(entry).not.toHaveProperty('projectName');
      expect(valid(entry)).toBe(true);
    });
  });

  describe('retry', () => {
    it('should map the failure and the time of the retry, open', () => {
      const entry = entries.retry({ roleName: 'CEO', errorMessage: 'Service unavailable', attempt: 2, timeout: { expiresAt: 1_700_000_000_000, durationMs: 30_000 } });

      expect(entry).toMatchObject({
        type: 'retry',
        roleName: 'CEO',
        errorMessage: 'Service unavailable',
        attempt: 2,
        timeout: { expiresAt: 1_700_000_000_000, durationMs: 30_000 },
        closed: false,
      });
      expect(valid(entry)).toBe(true);
    });
  });

  describe('question', () => {
    it('should map every field', () => {
      const entry = entries.question(prompt);

      expect(entry).toMatchObject({
        type: 'question',
        askerRole: 'DEVELOPER',
        askerRoleName: 'Developer',
        projectName: 'app',
        text: 'Which?',
        rationale: 'Because',
        options: ['a', 'b'],
        number: 1,
        total: 2,
        closed: false,
        message: 'Before asking',
      });
      expect(valid(entry)).toBe(true);
    });

    it('should carry the recommended option and the time the question expires', () => {
      const entry = entries.question({
        ...prompt,
        question: { ...prompt.question, recommendedIndex: 2 },
        timeout: { expiresAt: 1_700_000_000_000, durationMs: 300_000 },
      });

      expect(entry).toMatchObject({ recommendedIndex: 2, timeout: { expiresAt: 1_700_000_000_000, durationMs: 300_000 } });
      expect(valid(entry)).toBe(true);
    });

    it('should omit absent optional fields', () => {
      const entry = entries.question({
        ...prompt,
        asker: { ...asker, projectName: null },
        question: { text: 'Which?', options: [] },
        message: undefined,
      });

      expect(entry).not.toHaveProperty('projectName');
      expect(entry).not.toHaveProperty('rationale');
      expect(entry).not.toHaveProperty('message');
      expect(entry).not.toHaveProperty('recommendedIndex');
      expect(entry).not.toHaveProperty('timeout');
    });
  });

  describe('agentResponse', () => {
    it('should map the turn result', () => {
      const entry = entries.agentResponse({ response: 'ok', status: 'failed', errorMessage: 'boom', agentInfo });

      expect(entry).toMatchObject({ type: 'agent_response', status: 'failed', response: 'ok', errorMessage: 'boom', agentInfo });
      expect(valid(entry)).toBe(true);
    });

    it('should omit the error and agent info when absent', () => {
      const entry = entries.agentResponse({ response: 'ok', status: 'completed' });

      expect(entry).not.toHaveProperty('errorMessage');
      expect(entry).not.toHaveProperty('agentInfo');
    });
  });

  describe('questionAnswer', () => {
    it('should record the option picked and mark an answer the timeout assumed', () => {
      const question = { text: 'Which?', options: ['a', 'b'] };

      expect(entries.questionAnswer({ question, number: 1, answer: 'b', optionNumber: 2 })).toEqual({ text: 'b', optionNumber: 2 });
      expect(entries.questionAnswer({ question, number: 1, answer: 'b', optionNumber: 2, timedOut: true })).toEqual({ text: 'b', optionNumber: 2, assumed: true });
    });

    it('should keep the files sent with a written answer', () => {
      const file = { path: 'u/a.png', name: 'a.png' };

      expect(entries.questionAnswer({ question: { text: 'Which?', options: [] }, number: 1, answer: 'see' }, [file])).toEqual({ text: 'see', attachments: [file] });
    });
  });

  describe('submission', () => {
    it('should add nothing while questions of the round remain open', () => {
      expect(entries.submission({ kind: 'recorded', answered: { question: prompt.question, number: 1, answer: 'a' }, remaining: [prompt] })).toEqual([]);
    });

    it('should warn after an invalid option, leaving the card as it is', () => {
      const [warning, ...rest] = entries.submission({ kind: 'invalid', prompt });

      expect(warning).toMatchObject({ type: 'notice', level: 'warning', text: expect.stringContaining('1 to 2') });
      expect(rest).toEqual([]);
    });

    it('should confirm the answers and open the round of the next asker, if any', () => {
      const answered = { question: prompt.question, number: 1, answer: 'a' };

      expect(entries.submission({ kind: 'answered', asker, answered, next: [prompt, prompt] }).map(entry => entry.type)).toEqual(['notice', 'question', 'question']);
      expect(entries.submission({ kind: 'answered', asker, answered })[0]).toMatchObject({ text: 'Answers sent to Developer (app).' });
      expect(entries.submission({ kind: 'answered', asker: { ...asker, projectName: null }, answered })[0]).toMatchObject({
        text: 'Answers sent to Developer.',
      });
    });
  });
});
