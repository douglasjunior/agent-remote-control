import { describe, expect, it } from '@rstest/core';

import { skillContext } from '../testing/skill-context.fixture.js';

import { SKILL_AUTHORING_SKILL } from './skill-authoring.skill.js';


describe('skill-authoring skill', () => {
  const skill = SKILL_AUTHORING_SKILL.buildContent(skillContext({ workspaceDir: '/home/user/workspaces' }));

  it('should be read by the CEO only, when the user asks for a skill', () => {
    expect(SKILL_AUTHORING_SKILL).toMatchObject({ name: 'skill-authoring', roles: ['CEO'] });
    expect(SKILL_AUTHORING_SKILL.description).toContain('Use when the user asks to create, change or review a skill');
  });

  it('should start from the existing skills and write with the tools, never files', () => {
    expect(skill).toContain('You write skills with the `skill_write` tool, and the server stores them; you never write skill files yourself.');
    expect(skill).toContain('1. List every skill with `skill_list`. Change an existing skill instead of adding one that overlaps it, and read it first with `skill_read`.');
    expect(skill).toContain('3. Write it with `skill_write`. Writing replaces the whole skill, so an update carries the full content.');
  });

  it('should give the shape of each field', () => {
    expect(skill).toContain('`name`: lowercase kebab-case, up to 64 characters');
    expect(skill).toContain('`roles`: the roles whose skill list shows it, so they read it when its description matches their work');
    expect(skill).toContain('`description`: one or two sentences, up to 1024 characters: what the skill covers, then when to read it');
    expect(skill).toContain('- `content`: the whole skill, in Markdown.');
  });

  it('should give a complete skill to copy, and the file the server stores it as, with no request tag', () => {
    expect(skill).toContain('A complete skill, to copy and adapt: the name `electron-testing`, the role `QA`, the description "Testing an Electron desktop app');
    expect(skill).toContain('## Setup\n');
    expect(skill).toContain('## When It Fails\n');
    expect(skill).toContain('The server stores the skill above as `skills/electron-testing/SKILL.md`');
    expect(skill).toContain('---\nname: electron-testing\ndescription: Testing an Electron desktop app');
    expect(skill).toContain('\nroles: QA\n---\n# Testing an Electron App');
    expect(skill).not.toContain('<skill_');
  });

  it('should write a process skill for every role it governs, one section per role', () => {
    expect(skill).toContain('names every role it governs in `roles`, yours included, and has one section per role');
    expect(skill).toContain('A process skill listed only for you forces you to name it in every delegation, and its readers miss it whenever you do not.');
  });

  it('should keep the content in English, prescriptive and within the role limits', () => {
    expect(skill).toContain('In English, whatever the language of the conversation');
    expect(skill).toContain('Prescriptive and concrete');
    expect(skill).toContain('a skill never asks an agent to do what its role forbids');
    expect(skill).toContain('No secrets, tokens or personal data');
  });
});
