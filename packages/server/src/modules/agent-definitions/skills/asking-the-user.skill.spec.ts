import { describe, expect, it } from '@rstest/core';

import { skillContext } from '../testing/skill-context.fixture.js';

import { ASKING_THE_USER_SKILL } from './asking-the-user.skill.js';


describe('asking-the-user skill', () => {
  const skill = ASKING_THE_USER_SKILL.buildContent(skillContext());

  it('should be read by the roles that ask the user', () => {
    expect(ASKING_THE_USER_SKILL).toMatchObject({ name: 'asking-the-user', roles: ['CEO', 'PRODUCT_OWNER', 'UX_DESIGNER', 'TECH_LEAD', 'IT_SUPPORT'] });
  });

  it('should teach the question grammar and how each question stands on its own', () => {
    expect(skill).toContain('<question rationale="why the answer matters">question text<option recommended>first choice</option>');
    expect(skill).toContain('never an "Other" option');
    expect(skill).toContain('each question must stand on its own');
    expect(skill).toContain('Always fill `rationale`');
    expect(skill).toContain('recommend only what is safe to proceed with');
    expect(skill).toContain('accepting it is an informed decision in one click');
  });

  it('should point to each role\'s own limits and forbid jargon and technology choices', () => {
    expect(skill).toContain('## Role Limits');
    expect(skill).toContain('Each role\'s system prompt sets its own scope and round limit');
    expect(skill).toContain('A coordinator asks about coordination and leaves what the product does and how it looks to the agents that settle it.');
    expect(skill).toContain('keep every question in plain language without technical or internal jargon, and never ask the user to choose technology.');
  });

  it('should look up facts before asking instead of asking them', () => {
    expect(skill).toContain('## Facts Are Not Questions');
    expect(skill).toContain('ask only what needs their judgment');
  });

  it('should never recommend an option on a consent question', () => {
    expect(skill).toContain('Never recommend an option on a question that asks for the user\'s consent');
  });

  it('should keep rounds short and assume recommended defaults for secondary details', () => {
    expect(skill).toContain('## Keeping Rounds Short');
    expect(skill).toContain('Ask essential questions together in one round');
    expect(skill).toContain('assume the recommended option and record it explicitly as an assumption');
    expect(skill).toContain('Do not add a separate confirmation round');
  });

  it('should explain how the answers come back', () => {
    expect(skill).toContain('They arrive as `<user_answers>`');
    expect(skill).toContain('<attachment path="..."/>');
    expect(skill).toContain('`status="timed_out"`');
  });
});
