import { Inject, Injectable, Optional } from '@nestjs/common';
import type { ChildProcess } from 'node:child_process';
import { tmpdir } from 'node:os';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { IAgentCliResolverPort } from '../ports/agent-cli-resolver.port.js';
import type { AgentConfig } from '../ports/agent.port.js';

import { AbstractAcpAdapter } from './abstract-acp.adapter.js';


@Injectable()
export class OpenCodeAdapter extends AbstractAcpAdapter {
  readonly agentName = 'opencode';

  constructor(
    @Inject(IAgentCliResolverPort) cliResolver: IAgentCliResolverPort,
    @Inject(IProcessRunnerPort)
    private readonly processRunner: IProcessRunnerPort,
    @Optional() preferredConfig?: AgentConfig,
  ) {
    super(cliResolver, preferredConfig ?? {});
  }

  protected spawnAgentProcess(): ChildProcess {
    const cwd = tmpdir();
    return this.processRunner.spawn(this.requireCli(), ['acp'], this.agentSpawnOptions(cwd));
  }
}
