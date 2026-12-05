import { describe, expect, it } from '@rstest/core';

import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';

import { AgentToolsConfigService } from './agent-tools-config.service.js';


describe('AgentToolsConfigService', () => {
  it('should follow the AGENT_MCP_ENABLED setting, on by default', () => {
    const settings = new StubRuntimeSettings();
    const config = new AgentToolsConfigService(settings);

    expect(config.isEnabled()).toBe(true);
    settings.set('AGENT_MCP_ENABLED', false);
    expect(config.isEnabled()).toBe(false);
  });
});
