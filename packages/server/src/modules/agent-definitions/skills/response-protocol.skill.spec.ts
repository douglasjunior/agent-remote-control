import { describe, expect, it } from '@rstest/core';

import { skillContext } from '../testing/skill-context.fixture.js';

import { RESPONSE_PROTOCOL_SKILL } from './response-protocol.skill.js';


const WORKSPACE_DIR = '/home/user/workspaces';

describe('response-protocol skill', () => {
  const skill = RESPONSE_PROTOCOL_SKILL.buildContent(skillContext({ workspaceDir: WORKSPACE_DIR }));

  it('should be read by the CEO only', () => {
    expect(RESPONSE_PROTOCOL_SKILL).toMatchObject({ name: 'response-protocol', roles: ['CEO'] });
  });

  it('should explain attachments with absolute paths converted from agent reports', () => {
    expect(skill).toContain(`<attachment path="${WORKSPACE_DIR}/my-app/docs/report.pdf">Report</attachment>`);
    expect(skill).toContain(`becomes \`${WORKSPACE_DIR}/my-app/docs/report.pdf\``);
    expect(skill).toContain('only in an answer, never in a response that delegates');
  });

  it('should list questions to the user as an outcome that continues the turn', () => {
    expect(skill).toContain('- **Questions**: one or more `<question>` tags');
    expect(skill).toContain('Never combine questions with delegations or attachments.');
    expect(skill).toContain('## Questions to the User\nThe `asking-the-user` skill has the guide: read it before asking.');
  });

  it('should let a response delegate a task created with the tools before it', () => {
    expect(skill).toContain('The board tools (see the `artifact-board` skill) are not an outcome: you call them while you work, before the response, and each answers at once: you can create a task and delegate it in the same response');
    expect(skill).not.toContain('request_results');
  });

  it('should cover every pending request and report each agent result', () => {
    expect(skill).toContain('the final answer covers each pending request');
    expect(skill).toContain('each `<agent_result>` is reported even when a newer message moved the conversation on');
  });
});
