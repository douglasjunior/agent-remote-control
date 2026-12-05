import { describe, expect, it } from '@rstest/core';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { StubChildEnvironment } from '../../child-processes/testing/stub-child-environment.js';

import { NodeWorkspaceCommandAdapter } from './node-workspace-command.adapter.js';


describe('NodeWorkspaceCommandAdapter', () => {
  const adapter = new NodeWorkspaceCommandAdapter(new StubChildEnvironment(process.env));

  it('should run a program in a folder and return what it wrote', async () => {
    const folder = realpathSync(mkdtempSync(join(tmpdir(), 'arc-command-')));
    try {
      const result = await adapter.run(folder, process.execPath, ['-e', 'process.stdout.write(process.cwd()); process.stderr.write("!")']);

      expect(result).toEqual({ exitCode: 0, output: `${folder}!` });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('should return the exit code of a program that fails', async () => {
    const result = await adapter.run(tmpdir(), process.execPath, ['-e', 'process.stderr.write("no"); process.exit(3)']);

    expect(result).toEqual({ exitCode: 3, output: 'no' });
  });

  it('should report a program that cannot start as a failure', async () => {
    const result = await adapter.run(tmpdir(), 'arc-no-such-program', []);

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain('arc-no-such-program');
  });

  it('should report a command that outlives its time limit as a failure', async () => {
    const result = await adapter.run(tmpdir(), process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { timeoutMs: 100 });

    expect(result.exitCode).toBe(1);
  });

  it('should run a program with the environment built for it', async () => {
    const environment = new StubChildEnvironment({ ARC_PROBE: 'base' });
    const result = await new NodeWorkspaceCommandAdapter(environment)
      .run(tmpdir(), process.execPath, ['-e', 'process.stdout.write(`${process.env.ARC_PROBE}${process.env.GIT_TERMINAL_PROMPT}${process.env.HOME}`)']);

    expect(result.output).toBe('base0undefined');
    expect(environment.requests).toEqual([{ cwd: tmpdir(), variables: { GIT_TERMINAL_PROMPT: '0' } }]);
  });

  it('should run a command line through the shell', async () => {
    const result = await adapter.runShell(tmpdir(), 'echo one && echo two');

    expect(result.exitCode).toBe(0);
    expect(result.output.split(/\s+/).filter(Boolean)).toEqual(['one', 'two']);
  });
});
