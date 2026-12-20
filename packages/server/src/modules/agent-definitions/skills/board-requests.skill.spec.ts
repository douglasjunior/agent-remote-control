import { describe, expect, it } from '@rstest/core';

import {
  CEO_ARTIFACT_ACCESS,
  CODE_REVIEWER_ARTIFACT_ACCESS,
  DEVELOPER_ARTIFACT_ACCESS,
  PRODUCT_OWNER_ARTIFACT_ACCESS,
  TECH_LEAD_ARTIFACT_ACCESS,
} from '../constants/artifact-access.constant.js';
import { SKILL_NAMES } from '../constants/skill-names.constant.js';
import { buildArtifactProtocolBrief } from '../prompts/artifact-protocol.prompt.js';
import { skillContext } from '../testing/skill-context.fixture.js';

import { BOARD_REQUESTS_SKILL, buildBoardRequestsBody } from './board-requests.skill.js';


describe('board-requests skill', () => {
  it('should be read by every executor role, the CEO having the board in its own skill', () => {
    expect(BOARD_REQUESTS_SKILL.name).toBe('board-requests');
    expect(BOARD_REQUESTS_SKILL.roles).toEqual(['GIT_OPS', 'PRODUCT_OWNER', 'UX_DESIGNER', 'TECH_LEAD', 'DEVELOPER', 'CODE_REVIEWER', 'QA']);
  });

  it('should hold the full board protocol, written for the access of the reader', () => {
    const developer = BOARD_REQUESTS_SKILL.buildContent(skillContext({ artifacts: DEVELOPER_ARTIFACT_ACCESS }));
    const lead = BOARD_REQUESTS_SKILL.buildContent(skillContext({ artifacts: TECH_LEAD_ARTIFACT_ACCESS }));

    expect(developer.startsWith('# Board Requests\n\nThe work of this conversation lives on a board')).toBe(true);
    expect(developer).toBe(`# Board Requests\n\n${buildBoardRequestsBody(DEVELOPER_ARTIFACT_ACCESS)}`);
    expect(developer).not.toContain('read as a tree');
    expect(lead).toContain('read as a tree');
  });

  it('should be named by the board brief of every executor', () => {
    expect(buildArtifactProtocolBrief(DEVELOPER_ARTIFACT_ACCESS)).toContain(`in the \`${SKILL_NAMES.boardRequests}\` skill`);
  });

  describe('body', () => {
    it('should keep the model of the board and its rules, and say the tools answer at once', () => {
      const instructions = buildBoardRequestsBody(DEVELOPER_ARTIFACT_ACCESS);

      expect(instructions).toContain('A feature groups the tasks of one initiative');
      expect(instructions).toContain('A feature links one or more project folders of the workspace root, and a task works in exactly one of them.');
      expect(instructions).toContain('is one feature linking them, never one feature per project.');
      expect(instructions).toContain('- `technical_solution`: Technical solution');
      expect(instructions).toContain('You read and change the board with the tools of the `arc` MCP server, during your turn and before your final answer.');
      expect(instructions).toContain('Each call answers at once with its result: what you read, the id of what you created, or the reason the board refused the call, which you correct before going on. Their schemas give the arguments.');
      expect(instructions).toContain('- Sections you write: `implementation_notes`.');
      expect(instructions).toContain('you change only the task you were delegated');
    });

    it('should say what the tools of a task agent are for, leaving their arguments to the schemas', () => {
      const instructions = buildBoardRequestsBody(DEVELOPER_ARTIFACT_ACCESS);

      expect(instructions).toContain('#### Tools');
      expect(instructions).toContain('- `artifact_list` and `artifact_read` find and read the tasks of the board, such as the tasks yours depends on.');
      expect(instructions).toContain('- `artifact_update` changes an artifact: give only what changes.');
      expect(instructions).toContain('- `artifact_comment` adds a comment to the artifact');
      expect(instructions).not.toContain('artifact_create');
      expect(instructions).not.toContain('read as a tree');
      expect(instructions).not.toContain('mode');
    });

    it('should give the agents that manage the board creation, whole features and the returned id', () => {
      const instructions = buildBoardRequestsBody(PRODUCT_OWNER_ARTIFACT_ACCESS);

      expect(instructions).toContain('- `artifact_list` lists artifacts one line each, and `artifact_read` reads them in full: a feature comes with the list of its tasks, or with the full content of every task under it when read as a tree.');
      expect(instructions).toContain('- `artifact_create` returns the id of the new artifact, which the `parent` and `depends_on` of the next creations take. The `overview` of what you create is yours to write.');
      expect(instructions).toContain('A task that owes no refinement starts `ready`; anything else starts in the `backlog`.');
      expect(instructions).toContain('Meanwhile you cannot change it; comment instead.');
    });

    it('should tell the CEO when to set a status and that it steers a held artifact through its status and refinements', () => {
      const instructions = buildBoardRequestsBody(CEO_ARTIFACT_ACCESS);

      expect(instructions).toContain('The server sets the status a delegation or a verdict leaves, so set one only for a decision');
      expect(instructions).toContain('Meanwhile you change only its status and refinement states; comment instead.');
      expect(instructions).not.toContain('read as a tree');
    });

    it('should give no status rule to an agent that does not set the status', () => {
      expect(buildBoardRequestsBody(CODE_REVIEWER_ARTIFACT_ACCESS)).not.toContain('set one only for a decision');
    });

    it('should name no section and no field of an agent that writes neither', () => {
      const instructions = buildBoardRequestsBody({ scope: 'task', sections: [], fields: [] });

      expect(instructions).not.toContain('artifact_update');
      expect(instructions).toContain('- You write no section. Record what the next agent must know as a comment on the artifact.');
      expect(instructions).not.toContain('Fields you change');
    });

    it('should write no request tag', () => {
      for (const access of [CEO_ARTIFACT_ACCESS, PRODUCT_OWNER_ARTIFACT_ACCESS, DEVELOPER_ARTIFACT_ACCESS]) {
        expect(buildBoardRequestsBody(access)).not.toMatch(/<(artifact_|section|pull_request)|request_result/);
      }
    });
  });
});
