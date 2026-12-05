import { describe, expect, it } from '@rstest/core';

import { StubAgentCliResolver } from './stub-agent-cli-resolver.js';


describe('StubAgentCliResolver', () => {
  it('should resolve the paths it was given and report the other agents as missing', () => {
    const resolver = new StubAgentCliResolver({ claude: '/bin/claude' });

    expect(resolver.resolve('claude')).toBe('/bin/claude');
    expect(resolver.resolve('codex')).toBeNull();
  });
});
