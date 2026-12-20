import { describe, expect, it } from '@rstest/core';

import {
  CEO_ARTIFACT_ACCESS,
  DEVELOPER_ARTIFACT_ACCESS,
  GIT_OPS_ARTIFACT_ACCESS,
  PRODUCT_OWNER_ARTIFACT_ACCESS,
} from '../constants/artifact-access.constant.js';
import { SKILL_NAMES } from '../constants/skill-names.constant.js';

import { buildArtifactProtocolBrief } from './artifact-protocol.prompt.js';


describe('artifact-protocol.prompt', () => {
  it('should open with the board as the team\'s memory and send the agent to the board-requests skill for the rest', () => {
    const brief = buildArtifactProtocolBrief(DEVELOPER_ARTIFACT_ACCESS);

    expect(brief.startsWith('### The Board\n')).toBe(true);
    expect(brief).toContain('The board is the memory of the team');
    expect(brief).toContain(`in the \`${SKILL_NAMES.boardRequests}\` skill, written for your role: read it before a call you are not sure of.`);
  });

  it('should name the tools of the arc server the role uses, which answer at once, and when to write to the board', () => {
    const brief = buildArtifactProtocolBrief(DEVELOPER_ARTIFACT_ACCESS);

    expect(brief).toContain('You read and change it with the tools of the `arc` MCP server (`artifact_read`, `artifact_update`, `artifact_comment`), which you call during your turn and which answer at once.');
    expect(brief).toContain('Write to the board before your final answer, which ends your turn. A call the board refuses returns the reason: correct it before you go on.');
  });

  it('should name artifact_create only for an agent that creates', () => {
    expect(buildArtifactProtocolBrief(PRODUCT_OWNER_ARTIFACT_ACCESS)).toContain('`artifact_update`, `artifact_create`, `artifact_comment`');
    expect(buildArtifactProtocolBrief(DEVELOPER_ARTIFACT_ACCESS)).not.toContain('artifact_create');
  });

  it.each([CEO_ARTIFACT_ACCESS, PRODUCT_OWNER_ARTIFACT_ACCESS, DEVELOPER_ARTIFACT_ACCESS, GIT_OPS_ARTIFACT_ACCESS])('should write no request tag', (access) => {
    const brief = buildArtifactProtocolBrief(access);

    expect(brief).not.toContain('<artifact_');
    expect(brief).not.toContain('<section');
    expect(brief).not.toContain('<pull_request');
  });

  describe('scope', () => {
    it('should limit an agent of the task scope to tasks, and to the task it was delegated', () => {
      const brief = buildArtifactProtocolBrief(DEVELOPER_ARTIFACT_ACCESS);

      expect(brief).toContain('You read tasks only and change only the task you were delegated, whose content opens your prompt in a `[DELEGATED_ARTIFACT]` block.');
      expect(brief).not.toContain('is not changed under you');
    });

    it.each([
      ['tree', PRODUCT_OWNER_ARTIFACT_ACCESS],
      ['board', CEO_ARTIFACT_ACCESS],
    ])('should let an agent of the %s scope leave the artifacts held by others alone', (_scope, access) => {
      const brief = buildArtifactProtocolBrief(access);

      expect(brief).toContain('An artifact another agent holds is not changed under you; comment on it instead.');
      expect(brief).not.toContain('You read tasks only');
    });
  });

  describe('sections and fields', () => {
    it('should add the overview of a created artifact to the sections of an agent that does not write it otherwise', () => {
      const brief = buildArtifactProtocolBrief({ scope: 'tree', create: true, sections: ['technical_solution'], fields: [] });

      expect(brief).toContain('Sections you write: `technical_solution`, and the `overview` of an artifact you create.');
    });

    it('should not repeat the overview when the agent writes it already', () => {
      const brief = buildArtifactProtocolBrief(CEO_ARTIFACT_ACCESS);

      expect(brief).toContain('Sections you write: `overview`.');
      expect(brief).not.toContain('of an artifact you create');
    });

    it('should not mention the overview of a created artifact to an agent that cannot create', () => {
      expect(buildArtifactProtocolBrief({ scope: 'task', sections: ['review_findings'], fields: [] })).not.toContain('of an artifact you create');
    });

    it('should leave artifact_update out for an agent that writes nothing', () => {
      const brief = buildArtifactProtocolBrief({ scope: 'task', sections: [], fields: [] });

      expect(brief).not.toContain('artifact_update');
      expect(brief).toContain('You write no section. Record what the next agent must know as a comment.');
    });

    it('should name the sections and fields of an agent that writes both', () => {
      expect(buildArtifactProtocolBrief(DEVELOPER_ARTIFACT_ACCESS)).toContain('Sections you write: `implementation_notes`. Fields you change: branch, pull_requests.');
    });

    it('should name the fields of an agent that writes no section', () => {
      expect(buildArtifactProtocolBrief(GIT_OPS_ARTIFACT_ACCESS)).toContain('You write no section; fields you change: branch, pull_requests. Record what the next agent must know as a comment.');
    });

    it('should name no field for an agent that writes sections but no fields', () => {
      const brief = buildArtifactProtocolBrief({ scope: 'task', sections: ['review_findings'], fields: [] });

      expect(brief).toContain('Sections you write: `review_findings`.');
      expect(brief).not.toContain('Fields you change');
    });
  });
});
