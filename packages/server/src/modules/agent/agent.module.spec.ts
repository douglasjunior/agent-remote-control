import { type TestingModule } from '@nestjs/testing';
import { describe, expect, it } from '@rstest/core';

import { useTemporaryDataDir } from '../../../test/temporary-data-dir.js';
import { createTestingModule } from '../../../test/testing-module.js';

import { AcpAgentPortFactoryAdapter } from './adapters/acp-agent-port-factory.adapter.js';
import { ManagedProcessRunnerAdapter } from './adapters/managed-process-runner.adapter.js';
import { NodeFileSystemAdapter } from './adapters/node-file-system.adapter.js';
import { AgentModule } from './agent.module.js';
import { IAgentPortFactory } from './ports/agent-port-factory.port.js';
import { IFileSystemPort } from './ports/file-system.port.js';
import { IProcessRunnerPort } from './ports/process-runner.port.js';


describe('AgentModule', () => {
  useTemporaryDataDir();

  it('should compile the module and resolve all port providers', async () => {
    const module: TestingModule = await createTestingModule({
      imports: [AgentModule],
    }).compile();

    const agentFactory = module.get<IAgentPortFactory>(IAgentPortFactory);
    const processRunner = module.get<IProcessRunnerPort>(IProcessRunnerPort);
    const fileSystem = module.get<IFileSystemPort>(IFileSystemPort);

    expect(agentFactory).toBeInstanceOf(AcpAgentPortFactoryAdapter);
    expect(processRunner).toBeInstanceOf(ManagedProcessRunnerAdapter);
    expect(fileSystem).toBeInstanceOf(NodeFileSystemAdapter);
    await module.close();
  });
});
