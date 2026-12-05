import { classifyAgentFailure } from './agent-failure.util.js';


describe('classifyAgentFailure', () => {
  it.each([
    'The agy agent CLI was not found in PATH (spawn agy ENOENT).',
    'sh: codex: command not found',
  ])('should read a CLI that cannot start in "%s"', (message) => {
    expect(classifyAgentFailure(message)).toBe('setup');
  });

  it.each([
    'Authentication required: run claude /login',
    'Not logged in. Please sign in again.',
    'Request failed with status 401',
    'Invalid credentials',
  ])('should read a lost login in "%s"', (message) => {
    expect(classifyAgentFailure(message)).toBe('login');
  });

  it.each([
    'You have hit your usage limit for this account',
    'Rate limit exceeded, retry later',
    'HTTP 429 Too Many Requests',
    'Quota exhausted',
  ])('should read a usage limit in "%s"', (message) => {
    expect(classifyAgentFailure(message)).toBe('quota');
  });

  it('should call any other error a failure', () => {
    expect(classifyAgentFailure('The agent process exited with code 1')).toBe('failed');
  });
});
