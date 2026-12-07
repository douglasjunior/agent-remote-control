import { AgentAuthRequiredError, AgentCliMissingError } from '../../agent/ports/agent.port.js';

import { isPermanentFailure } from './permanent-failure.util.js';


describe('permanent-failure.util', () => {
  it('should recognize an error that declares itself permanent', () => {
    expect(isPermanentFailure(new AgentCliMissingError('Codex'))).toBe(true);
    expect(isPermanentFailure(new AgentAuthRequiredError('codex', 'Login required'))).toBe(true);
    expect(isPermanentFailure(Object.assign(new Error('needs you'), { permanent: true }))).toBe(true);
  });

  it('should not take another failure for a permanent one', () => {
    expect(isPermanentFailure(new Error('boom'))).toBe(false);
    expect(isPermanentFailure(Object.assign(new Error('later'), { permanent: false }))).toBe(false);
    expect(isPermanentFailure({ permanent: true })).toBe(false);
    expect(isPermanentFailure('permanent')).toBe(false);
  });
});
