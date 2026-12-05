import { describe, expect, it } from '@rstest/core';

import { SKILL_NAMES } from '../constants/skill-names.constant.js';

import { USER_QUESTIONS_BRIEF } from './user-questions.prompt.js';


describe('user-questions.prompt', () => {
  it('should give the question tag in brief', () => {
    expect(USER_QUESTIONS_BRIEF.startsWith('### Asking the User\n')).toBe(true);
    expect(USER_QUESTIONS_BRIEF).toContain('<question rationale="what the answer changes in the work">question text<option recommended>safest choice</option>');
    expect(USER_QUESTIONS_BRIEF).toContain('in your final response, never in plain prose');
  });

  it('should recommend the safest option first and treat a timed-out answer as provisional', () => {
    expect(USER_QUESTIONS_BRIEF).toContain('Put the option you recommend first and mark it `recommended`');
    expect(USER_QUESTIONS_BRIEF).toContain('`status="timed_out"` as provisional');
  });

  it('should never recommend an option on a question that asks for consent', () => {
    expect(USER_QUESTIONS_BRIEF).toContain('never on a question that asks for the user\'s consent');
  });

  it('should keep each question standing on its own', () => {
    expect(USER_QUESTIONS_BRIEF).toContain('each question stands on its own');
  });

  it('should leave facts to the agent and keep rounds short with defaults for secondary details', () => {
    expect(USER_QUESTIONS_BRIEF).toContain('A fact is not a question');
    expect(USER_QUESTIONS_BRIEF).toContain('so only decisions reach the user');
    expect(USER_QUESTIONS_BRIEF).toContain('Ask only the decisions that change the work, all at once in the fewest rounds your role allows');
    expect(USER_QUESTIONS_BRIEF).toContain('assume the recommended option for secondary details');
    expect(USER_QUESTIONS_BRIEF).toContain('never ask again what was already answered');
  });

  it('should send the agent to the skill with the rest of the guide', () => {
    expect(USER_QUESTIONS_BRIEF).toContain(`The \`${SKILL_NAMES.askingTheUser}\` skill covers the rest`);
  });
});
