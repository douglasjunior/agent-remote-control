import { initializeI18n } from '../i18n/i18n.js';

import { profileSummary } from './role-profile.js';


describe('profileSummary', () => {
  it('should join the agent, model and effort the role runs on', () => {
    expect(profileSummary({
      role: 'QA',
      roleName: 'QA Agent',
      agent: { id: 'copilot', name: 'GitHub Copilot', available: true },
      model: { id: 'auto', name: 'Auto' },
      effort: { id: 'high', name: 'High' },
    })).toBe('GitHub Copilot · Auto · High');
    initializeI18n('pt');
    expect(profileSummary({
      role: 'QA',
      roleName: 'QA Agent',
      agent: { id: 'copilot', name: 'GitHub Copilot', available: true },
      effort: { id: 'low', name: 'Low' },
    })).toBe('GitHub Copilot · Baixo');
    initializeI18n('en');
    expect(profileSummary({ role: 'QA', roleName: 'QA Agent', agent: { id: 'codex', name: 'Codex', available: false } })).toBe('Codex');
    expect(profileSummary({ role: 'QA', roleName: 'QA Agent' })).toBe('Not configured');
  });
});
