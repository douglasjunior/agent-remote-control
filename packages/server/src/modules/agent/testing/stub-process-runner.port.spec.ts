import { describe, expect, it } from '@rstest/core';

import { StubProcessRunner } from './stub-process-runner.port.js';


describe('StubProcessRunner', () => {
  it('should answer a run with the result it is given and record the signal of the run', async () => {
    const runner = new StubProcessRunner();
    runner.runResult = async () => ({ exitCode: 3, output: 'failed' });
    const controller = new AbortController();

    await expect(runner.run('claude', ['--version'], { signal: controller.signal })).resolves.toEqual({ exitCode: 3, output: 'failed' });
    expect(runner.runs).toEqual([{ command: 'claude', args: ['--version'], signal: controller.signal }]);
  });

  it('should exit an interactive command with code 0', async () => {
    await expect(new StubProcessRunner().runInteractive()).resolves.toBe(0);
  });

  it('should do nothing when the process is re-executed', () => {
    expect(() => new StubProcessRunner().reexec()).not.toThrow();
  });
});
