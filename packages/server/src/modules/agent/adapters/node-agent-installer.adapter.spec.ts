import { mkdtempSync, readFileSync, readlinkSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AgentToolsDirectoryService } from '../../paths/services/agent-tools-directory.service.js';
import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubProcessRunner } from '../testing/stub-process-runner.port.js';

import { NodeAgentInstallerAdapter } from './node-agent-installer.adapter.js';


describe('NodeAgentInstallerAdapter', () => {
  let dataDir: string;
  let runner: StubProcessRunner;
  let installer: NodeAgentInstallerAdapter;
  const agentsDir = () => join(dataDir, 'agents');

  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), 'agent-installer-'));
    rs.stubEnv('AGENT_TOOLS_DIR', '');
    runner = new StubProcessRunner();
    installer = new NodeAgentInstallerAdapter(runner, new AgentToolsDirectoryService(dataDirectoryAt(dataDir)));
    installer.platform = 'linux';
    installer.arch = 'x64';
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rmSync(dataDir, { recursive: true, force: true });
  });

  it('should describe each agent it knows, and only point to the instructions of a script on Windows', () => {
    expect(installer.recipe('claude')).toEqual({ method: 'bundled' });
    expect(installer.recipe('copilot')).toEqual({ method: 'package' });
    expect(installer.recipe('cursor')).toEqual({ method: 'script' });
    expect(installer.recipe('unknown')).toBeUndefined();

    installer.platform = 'win32';
    expect(installer.recipe('agy')).toEqual({ method: 'manual', instructionsUrl: 'https://antigravity.google/' });
  });

  it('should refuse an agent it cannot install', async () => {
    expect(await installer.install('unknown')).toEqual({ ok: false, error: 'unknown cannot be installed from here.' });
    installer.platform = 'win32';
    expect(await installer.install('cursor')).toEqual({ ok: false, error: 'cursor cannot be installed from here.' });
    expect(runner.runs).toEqual([]);
  });

  it('should link the Claude Code binary of the server\'s dependencies, replacing an earlier link', async () => {
    expect(await installer.install('claude')).toEqual({ ok: true });
    expect(await installer.install('claude')).toEqual({ ok: true });

    expect(readlinkSync(join(agentsDir(), 'bin', 'claude'))).toMatch(/claude-agent-sdk-linux-x64[\\/]claude$/);
  });

  it.each([['linux', 'riscv64'], ['win32', 'x64']] as const)('should fail on %s-%s, for which the installed dependencies hold no build', async (platform, arch) => {
    installer.platform = platform;
    installer.arch = arch;

    expect(await installer.install('claude')).toEqual({ ok: false, error: `Claude Code has no build for ${platform}-${arch} in the server's dependencies.` });
  });

  it('should write a Codex launcher that runs the bundled Codex with this Node.js', async () => {
    expect(await installer.install('codex')).toEqual({ ok: true });

    const launcher = join(agentsDir(), 'bin', 'codex');
    expect(readFileSync(launcher, 'utf8')).toMatch(new RegExp(`^#!/bin/sh\\nexec '${process.execPath.replaceAll('/', '\\/')}' '.*@openai[\\\\/]codex[\\\\/]bin[\\\\/]codex\\.js' "\\$@"\\n$`));
    expect(statSync(launcher).mode & 0o111).not.toBe(0);
  });

  it('should write a Codex command file on Windows', async () => {
    installer.platform = 'win32';

    expect(await installer.install('codex')).toEqual({ ok: true });
    expect(readFileSync(join(agentsDir(), 'codex.cmd'), 'utf8')).toMatch(/^@".+" ".+codex\.js" %\*\r\n$/);
  });

  it('should install a package into the folder with npm, through cmd.exe on Windows', async () => {
    expect(await installer.install('copilot')).toEqual({ ok: true });
    installer.platform = 'win32';
    await installer.install('opencode');

    expect(runner.runs.map(({ command, args }) => [command, ...args])).toEqual([
      ['npm', 'install', '--global', '--prefix', agentsDir(), '@github/copilot'],
      ['cmd.exe', '/d', '/s', '/c', 'npm', 'install', '--global', '--prefix', agentsDir(), 'opencode-ai'],
    ]);
  });

  it('should run the vendor\'s script and report the end of its output when it fails', async () => {
    runner.runResult = async () => ({ exitCode: 7, output: `${'x'.repeat(700)}curl: (6) Could not resolve host\n` });

    const outcome = await installer.install('cursor');

    expect(runner.runs[0]).toMatchObject({ command: 'bash', args: ['-o', 'pipefail', '-c', 'curl -fsSL https://cursor.com/install | bash'] });
    expect(outcome).toEqual({ ok: false, error: expect.stringMatching(/^The installer stopped with code 7: x+curl: \(6\) Could not resolve host$/) });
    expect((outcome as { error: string }).error.length).toBeLessThan(700);
  });

  it('should report an error that is not an Error', async () => {
    runner.runResult = () => Promise.reject('broken');

    expect(await installer.install('copilot')).toEqual({ ok: false, error: 'broken' });
  });
});
