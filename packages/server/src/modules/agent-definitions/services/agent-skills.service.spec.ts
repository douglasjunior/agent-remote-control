import { describe, expect, it } from '@rstest/core';

import type { AgentSkillInput } from '../../orchestrator/models/agent-skill.model.js';
import { workspaceDirectoryAt } from '../../paths/testing/fixed-directories.js';
import type { AgentSkillDefinition } from '../models/agent-skill-definition.model.js';
import type { IUserSkillStorePort } from '../ports/user-skill-store.port.js';

import { AgentRegistryService } from './agent-registry.service.js';
import { AgentSkillsService } from './agent-skills.service.js';


class StubUserSkillStore implements IUserSkillStorePort {
  skills: AgentSkillDefinition[] = [];
  readonly written: AgentSkillInput[] = [];

  async list(): Promise<readonly AgentSkillDefinition[]> {
    return this.skills;
  }

  async delete(name: string): Promise<boolean> {
    const before = this.skills.length;
    this.skills = this.skills.filter(skill => skill.name !== name);
    return this.skills.length < before;
  }

  async write(skill: AgentSkillInput): Promise<boolean> {
    this.written.push(skill);
    return !this.skills.some(existing => existing.name === skill.name);
  }
}

const userSkill = (name: string, roles: readonly string[], content = 'Run it.'): AgentSkillDefinition =>
  ({ name, description: `${name} skill.`, roles, buildContent: () => content });

const input = (overrides: Partial<AgentSkillInput> = {}): AgentSkillInput =>
  ({ name: 'electron-testing', description: 'Testing Electron apps.', roles: ['QA'], content: '# Electron', ...overrides });

describe('AgentSkillsService', () => {
  const setup = () => {
    const userSkills = new StubUserSkillStore();
    const service = new AgentSkillsService(new AgentRegistryService(), userSkills, workspaceDirectoryAt('/ws'));
    return { userSkills, service };
  };

  it('should list only the skills whose roles name the role, matched case-insensitively', async () => {
    const { service, userSkills } = setup();
    userSkills.skills = [userSkill('cypress', ['qa', 'DEVELOPER'])];

    const qa = (await service.list('QA')).map(skill => skill.name);
    const developer = (await service.list('developer')).map(skill => skill.name);

    expect(qa).toEqual(['board-requests', 'running-the-app', 'web-ui-testing', 'api-testing', 'mobile-testing', 'running-checks', 'role-guide', 'cypress']);
    expect(developer).toEqual(['board-requests', 'git-remote', 'project-preview', 'running-checks', 'role-guide', 'visual-foundations', 'responsive-mobile', 'interaction-states', 'accessibility', 'cypress']);
    expect((await service.list('CEO')).map(skill => skill.name)).toContain('artifact-board');
    expect(await service.list('UNKNOWN')).toEqual([]);
  });

  it('should build the content of a skill with the team of the reader and the workspaces root', async () => {
    const { service } = setup();

    const team = await service.read('CEO', 'agent-team', 'tags');
    const delegation = await service.read('ceo', 'Delegation-Protocol', 'tags');

    expect(team?.content).toContain('### QA — QA Agent');
    expect(team?.content).not.toContain('### CEO');
    expect(delegation?.content).toContain('`project="/ws/my-app"`');
  });

  it('should build the role guide with the system prompt of the reader', async () => {
    const { service } = setup();
    const registry = new AgentRegistryService();

    expect((await service.read('QA', 'role-guide', 'tags'))?.content).toBe(registry.getSystemPrompt('QA', 'tags'));
    expect((await service.read('developer', 'role-guide', 'tags'))?.content).toBe(registry.getSystemPrompt('DEVELOPER', 'tags'));
    expect((await service.read('CEO', 'role-guide', 'tags'))?.content).toBe(registry.getSystemPrompt('CEO', 'tags'));
  });

  it('should build a skill for the interface of the session reading it, the role guide included', async () => {
    const { service } = setup();
    const registry = new AgentRegistryService();

    expect((await service.read('QA', 'role-guide', 'tools'))?.content).toBe(registry.getSystemPrompt('QA', 'tools'));
    expect((await service.read('DEVELOPER', 'board-requests', 'tools'))?.content).toContain('the tools of the `arc` MCP server');
    expect((await service.read('DEVELOPER', 'board-requests', 'tags'))?.content).toContain('<artifact_update');
  });

  it('should build the workspace manifest path of a skill from the workspaces root', async () => {
    const { service } = setup();

    expect((await service.read('GIT_OPS', 'repository-setup', 'tags'))?.content).toContain('`/ws/workspace-manifest.json`');
  });

  it('should let a user skill replace a built-in one, roles included', async () => {
    const { service, userSkills } = setup();
    userSkills.skills = [userSkill('API-TESTING', ['DEVELOPER'], 'My way.')];

    expect((await service.list('QA')).map(skill => skill.name)).not.toContain('api-testing');
    expect((await service.list('DEVELOPER')).map(skill => skill.name)).toContain('API-TESTING');
    expect(await service.read('DEVELOPER', 'api-testing', 'tags')).toEqual({ name: 'API-TESTING', description: 'API-TESTING skill.', content: 'My way.' });
  });

  it('should let any role read any skill by name, built for the reader, listed for its role or not', async () => {
    const { service, userSkills } = setup();
    userSkills.skills = [userSkill('cypress', ['QA'])];

    expect((await service.list('TECH_LEAD')).map(skill => skill.name)).not.toContain('project-preview');
    expect(await service.read('TECH_LEAD', 'project-preview', 'tools')).toMatchObject({ name: 'project-preview', content: expect.stringContaining('Call `project_set_preview`') });
    expect(await service.read('CEO', 'cypress', 'tags')).toMatchObject({ content: 'Run it.' });
    expect((await service.read('QA', 'agent-team', 'tags'))?.content).toContain('### CEO');
    expect(await service.read('QA', 'missing', 'tags')).toBeUndefined();
  });

  it('should let a role that writes skills list every skill with its roles, and no other role', async () => {
    const { service, userSkills } = setup();
    userSkills.skills = [userSkill('cypress', ['QA'])];

    expect(service.writesSkills('QA')).toBe(false);
    expect(service.writesSkills('CEO')).toBe(true);
    const listing = await service.listAll();
    expect(listing).toContainEqual({ name: 'cypress', description: 'cypress skill.', roles: ['QA'], builtIn: false });
    expect(listing).toContainEqual(expect.objectContaining({ name: 'api-testing', roles: ['QA'], builtIn: true }));
  });

  it('should read any skill for a channel, built for the first of its roles', async () => {
    const { service, userSkills } = setup();
    userSkills.skills = [userSkill('cypress', ['QA'])];

    expect((await service.readAny('role-guide'))?.content).toBe(new AgentRegistryService().getSystemPrompt('GIT_OPS', 'tags'));
    expect(await service.readAny('Agent-Team')).toMatchObject({ name: 'agent-team', roles: ['CEO'], builtIn: true });
    expect((await service.readAny('agent-team'))?.content).not.toContain('### CEO');
    expect(await service.readAny('cypress')).toEqual({ name: 'cypress', description: 'cypress skill.', roles: ['QA'], builtIn: false, content: 'Run it.' });
    expect(await service.readAny('missing')).toBeUndefined();
    userSkills.skills = [userSkill('orphan', [])];
    expect(await service.readAny('orphan')).toMatchObject({ name: 'orphan', roles: [], content: 'Run it.' });
  });

  it('should delete a user skill, bringing back the built-in one it replaced', async () => {
    const { service, userSkills } = setup();
    userSkills.skills = [userSkill('api-testing', ['DEVELOPER'])];

    expect(await service.deleteUserSkill('api-testing')).toBe(true);
    expect(await service.deleteUserSkill('api-testing')).toBe(false);
    expect((await service.list('QA')).map(skill => skill.name)).toContain('api-testing');
  });

  it('should write a skill for known roles, in their canonical form', async () => {
    const { service, userSkills } = setup();

    expect(await service.write('CEO', input({ roles: ['qa', 'Developer'] }))).toEqual({ ok: true, created: true });
    userSkills.skills = [userSkill('electron-testing', ['QA'])];
    expect(await service.write('CEO', input())).toEqual({ ok: true, created: false });
    expect(userSkills.written[0]?.roles).toEqual(['QA', 'DEVELOPER']);
  });

  it.each([
    ['QA', input(), 'You cannot write skills.'],
    ['CEO', input({ name: 'Electron Testing' }), 'Name the skill in lowercase kebab-case, up to 64 characters, as in electron-testing.'],
    ['CEO', input({ name: 'a'.repeat(65) }), 'Name the skill in lowercase kebab-case, up to 64 characters, as in electron-testing.'],
    ['CEO', input({ name: 'api-testing' }), '"api-testing" is a built-in skill and is not replaced from a conversation. Choose another name.'],
    ['CEO', input({ description: 'd'.repeat(1025) }), 'The description has 1025 characters; keep it within 1024.'],
    ['CEO', input({ content: 'c'.repeat(30_001) }), 'The content has 30001 characters; keep it within 30000, or split it into several skills.'],
    ['CEO', input({ roles: ['QA', 'TESTER', 'X'] }), 'Unknown role "TESTER", "X". The roles are: CEO, GIT_OPS, PRODUCT_OWNER, UX_DESIGNER, TECH_LEAD, DEVELOPER, CODE_REVIEWER, QA, IT_SUPPORT.'],
  ])('should refuse a skill written by %s: %s', async (role, skill, error) => {
    const { service, userSkills } = setup();

    expect(await service.write(role, skill)).toMatchObject({ ok: false, error });
    expect(userSkills.written).toEqual([]);
  });
});
