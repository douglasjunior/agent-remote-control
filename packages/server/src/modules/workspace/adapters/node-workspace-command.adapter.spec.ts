import { describe, expect, it } from '@rstest/core';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ChildProcessRegistryService } from '../../child-processes/services/child-process-registry.service.js';
import { ChildSpawnerService } from '../../child-processes/services/child-spawner.service.js';
import { StubChildEnvironment } from '../../child-processes/testing/stub-child-environment.js';
import { StubUserShell } from '../../child-processes/testing/stub-user-shell.js';

import { NodeWorkspaceCommandAdapter } from './node-workspace-command.adapter.js';


describe('NodeWorkspaceCommandAdapter', () => {
  const registry = new ChildProcessRegistryService();
  const register = rs.spyOn(registry, 'register');
  const adapter = new NodeWorkspaceCommandAdapter(new ChildSpawnerService(new StubChildEnvironment(process.env), registry, new StubUserShell()), registry);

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
    expect(result.output).toContain('Timed out after 100 ms');
  });

  it('should end a command whose output exceeds the limit', async () => {
    const result = await adapter.run(tmpdir(), process.execPath, ['-e', 'process.stdout.write("x".repeat(20 * 1024 * 1024)); setTimeout(() => {}, 30000)']);

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain('The output exceeded the limit');
  });

  it('should report a program that a signal ended as a failure', async () => {
    const result = await adapter.run(tmpdir(), process.execPath, ['-e', 'process.kill(process.pid, "SIGKILL")']);

    expect(result).toEqual({ exitCode: 1, output: '\nEnded by a signal' });
  });

  it('should run a program with the environment built for it', async () => {
    const environment = new StubChildEnvironment({ ARC_PROBE: 'base' });
    const result = await new NodeWorkspaceCommandAdapter(new ChildSpawnerService(environment, registry, new StubUserShell()), registry)
      .run(tmpdir(), process.execPath, ['-e', 'process.stdout.write(`${process.env.ARC_PROBE}${process.env.GIT_TERMINAL_PROMPT}${process.env.HOME}`)']);

    expect(result.output).toBe('base0undefined');
    expect(environment.requests).toEqual([{ cwd: tmpdir(), variables: { GIT_TERMINAL_PROMPT: '0' } }]);
  });

  it('should register each process as the leader of its process group, so a shutdown ends it', async () => {
    await adapter.run(tmpdir(), process.execPath, ['-e', '0']);

    expect(register.mock.calls.at(-1)?.[1]).toEqual({ leadsGroup: process.platform !== 'win32' });
    expect(register.mock.calls.at(-1)?.[0].pid).toEqual(expect.any(Number));
  });

  it('should give a command line the variables it asks for', async () => {
    const result = await adapter.runShell(tmpdir(), `"${process.execPath}" -e "process.stdout.write(process.env.ARC_PROBE)"`, { env: { ARC_PROBE: 'frozen' } });

    expect(result.output).toBe('frozen');
  });

  it('should run a command line through the shell', async () => {
    const result = await adapter.runShell(tmpdir(), 'echo one && echo two');

    expect(result.exitCode).toBe(0);
    expect(result.output.split(/\s+/).filter(Boolean)).toEqual(['one', 'two']);
  });
});
