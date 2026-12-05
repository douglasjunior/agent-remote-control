import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';

import { openQuestions } from './open-question.js';


const at = '2026-01-01T00:00:00.000Z';
const question = (id: string, closed: boolean): ConversationEntry => ({
  id, at, type: 'question', askerRole: 'DEVELOPER', askerRoleName: 'Developer', text: id, options: [], number: 1, total: 1, closed,
});
const notice: ConversationEntry = { id: 'n', at, type: 'notice', level: 'info', text: 'x' };

describe('openQuestions', () => {
  it('should find the open round wherever it sits, in order, even before newer entries', () => {
    expect(openQuestions([question('q1', false), notice, question('q2', false), { ...notice, id: 'n2' }]).map(({ id }) => id)).toEqual(['q1', 'q2']);
  });

  it('should skip closed questions', () => {
    expect(openQuestions([question('q1', false), question('q2', true)]).map(({ id }) => id)).toEqual(['q1']);
    expect(openQuestions([question('q1', true), notice])).toEqual([]);
  });

  it('should be empty without questions', () => {
    expect(openQuestions([])).toEqual([]);
  });
});
