import { Inject, Injectable } from '@nestjs/common';
import { chmod, copyFile, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { AgentToolsDirectoryService } from '../../paths/services/agent-tools-directory.service.js';
import type { AgentInstallOutcome, AgentInstallRecipe, IAgentInstallerPort } from '../ports/agent-installer.port.js';
import { IProcessRunnerPort } from '../ports/process-runner.port.js';


type Recipe =
  | { readonly method: 'bundled' }
  | { readonly method: 'package'; readonly name: string }
  | { readonly method: 'script'; readonly url: string; readonly instructionsUrl: string };

const RECIPES: Readonly<Record<string, Recipe>> = {
  claude: { method: 'bundled' },
  codex: { method: 'bundled' },
  copilot: { method: 'package', name: '@github/copilot' },
  opencode: { method: 'package', name: 'opencode-ai' },
  cursor: { method: 'script', url: 'https://cursor.com/install', instructionsUrl: 'https://cursor.com/docs/cli/installation' },
  agy: { method: 'script', url: 'https://antigravity.google/cli/install.sh', instructionsUrl: 'https://antigravity.google/' },
};

/** The end of an installer's output kept in an error: enough for its last lines. */
const ERROR_OUTPUT_CHARS = 600;

/** An installer that has not finished by then is stopped, so a hung download frees the agent for another try. */
const INSTALL_TIMEOUT_MS = 10 * 60_000;

/**
 * Installs agent CLIs: Claude Code and Codex from the server's own dependencies and Copilot and OpenCode with npm, into
 * `AGENT_TOOLS_DIR`, and Cursor and Antigravity with their vendors' scripts, which install into `~/.local/bin` and
 * have no Windows version. `IUserPathPort` puts both folders on the `PATH`.
 */
@Injectable()
export class NodeAgentInstallerAdapter implements IAgentInstallerPort {
  platform: NodeJS.Platform = process.platform;
  arch: string = process.arch;

  constructor(
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    private readonly agentTools: AgentToolsDirectoryService,
  ) {}

  recipe(agentId: string): AgentInstallRecipe | undefined {
    const recipe = RECIPES[agentId];
    if (!recipe) {
      return undefined;
    }
    if (recipe.method === 'script' && this.platform === 'win32') {
      return { method: 'manual', instructionsUrl: recipe.instructionsUrl };
    }
    return { method: recipe.method };
  }

  async install(agentId: string): Promise<AgentInstallOutcome> {
    const recipe = RECIPES[agentId];
    if (!recipe || this.recipe(agentId)!.method === 'manual') {
      return { ok: false, error: `${agentId} cannot be installed from here.` };
    }
    try {
      switch (recipe.method) {
        case 'bundled':
          await this.linkBundled(agentId);
          return { ok: true };
        case 'package':
          return await this.run(this.npm(['install', '--global', '--prefix', this.agentTools.resolve(), recipe.name]));
        case 'script':
          return await this.run(['bash', '-o', 'pipefail', '-c', `curl -fsSL ${recipe.url} | bash`]);
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  private async linkBundled(agentId: string): Promise<void> {
    const bin = this.agentTools.binDirectory(this.platform);
    await mkdir(bin, { recursive: true });
    if (agentId === 'claude') {
      const binary = this.claudeBinary();
      const target = join(bin, this.platform === 'win32' ? 'claude.exe' : 'claude');
      await rm(target, { force: true });
      await (this.platform === 'win32' ? copyFile(binary, target) : symlink(binary, target));
      return;
    }
    const script = this.require(['@agentclientprotocol/codex-acp/dist/index.js']).resolve('@openai/codex/bin/codex.js');
    if (this.platform === 'win32') {
      await writeFile(join(bin, 'codex.cmd'), `@"${process.execPath}" "${script}" %*\r\n`);
      return;
    }
    const launcher = join(bin, 'codex');
    await writeFile(launcher, `#!/bin/sh\nexec ${this.quote(process.execPath)} ${this.quote(script)} "$@"\n`);
    await chmod(launcher, 0o755);
  }

  /** The native binary the Claude Agent SDK ships for this platform, the musl build when the glibc one is absent. */
  private claudeBinary(): string {
    const sdk = this.require(['@agentclientprotocol/claude-agent-acp/dist/index.js', '@anthropic-ai/claude-agent-sdk']);
    const name = `@anthropic-ai/claude-agent-sdk-${this.platform}-${this.arch}`;
    for (const candidate of [name, `${name}-musl`]) {
      try {
        return join(dirname(sdk.resolve(`${candidate}/package.json`)), this.platform === 'win32' ? 'claude.exe' : 'claude');
      } catch {
        // The next candidate, or none for this platform.
      }
    }
    throw new Error(`Claude Code has no build for ${this.platform}-${this.arch} in the server's dependencies.`);
  }

  /** A `require` that resolves from the last of a chain of packages, each resolved from the one before. */
  private require(chain: readonly string[]): NodeJS.Require {
    return chain.reduce((require, entry) => createRequire(require.resolve(entry)), createRequire(import.meta.url));
  }

  private quote(text: string): string {
    return `'${text.replaceAll('\'', '\'\\\'\'')}'`;
  }

  /** npm is a `.cmd` file on Windows, which only a shell runs. */
  private npm(args: readonly string[]): string[] {
    return this.platform === 'win32' ? ['cmd.exe', '/d', '/s', '/c', 'npm', ...args] : ['npm', ...args];
  }

  private async run([command, ...args]: readonly string[]): Promise<AgentInstallOutcome> {
    const { exitCode, output } = await this.processRunner.run(command, args, { signal: AbortSignal.timeout(INSTALL_TIMEOUT_MS) });
    return exitCode === 0
      ? { ok: true }
      : { ok: false, error: `The installer stopped with code ${exitCode}: ${output.trim().slice(-ERROR_OUTPUT_CHARS)}` };
  }
}
