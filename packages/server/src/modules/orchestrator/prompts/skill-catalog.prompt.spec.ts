import { describe, expect, it } from '@rstest/core';

import { buildSkillCatalogPrompt } from './skill-catalog.prompt.js';


describe('buildSkillCatalogPrompt', () => {
  const skills = [
    { name: 'playwright-web', description: 'Testing a web interface.' },
    { name: 'api-testing', description: 'Testing an HTTP API.' },
  ];

  it('should list each skill with when to use it, read with the skill_read tool of the arc server, besides the skills a project keeps in its files', () => {
    const prompt = buildSkillCatalogPrompt(skills);

    expect(prompt.startsWith('[SKILLS]\n')).toBe(true);
    expect(prompt).toContain('so you read one only with the `skill_read` tool of the `arc` MCP server, which returns its content at once (several names in one call): before work a skill describes, read it in full.');
    expect(prompt).toContain('A skill your task names is read the same way, also when it is not listed here.');
    expect(prompt).toContain('They add to the guidance and skills a project keeps in its own files, which you still follow.');
    expect(prompt).not.toContain('skill_write');
    expect(prompt).toContain('- playwright-web: Testing a web interface.\n- api-testing: Testing an HTTP API.\n[/SKILLS]');
  });

  it('should tell a role that writes skills which tools manage the skills of every role', () => {
    const prompt = buildSkillCatalogPrompt(skills, true);

    expect(prompt).toContain('`skill_list` lists them all with the roles whose skill list shows them, and `skill_write` creates or changes one');
    expect(prompt).toContain('read the skill below about writing skills.\n- playwright-web');
  });
});
