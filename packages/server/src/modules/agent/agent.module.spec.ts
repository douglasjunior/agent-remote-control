import { type TestingModule } from '@nestjs/testing';
import { describe, expect, it } from '@rstest/core';

import { useTemporaryDataDir } from '../../../test/temporary-data-dir.js';
import { createTestingModule } from '../../../test/testing-module.js';

import { AcpAgentPortFactoryAdapter } from './adapters/acp-agent-port-factory.adapter.js';
import { AgentModule } from './agent.module.js';
import { IAgentPortFactory } from './ports/agent-port-factory.port.js';


describe('AgentModule', () => {
  useTemporaryDataDir();

  it('should compile the module and resolve the agent factory', async () => {
    const module: TestingModule = await createTestingModule({
      imports: [AgentModule],
    }).compile();

    const agentFactory = module.get<IAgentPortFactory>(IAgentPortFactory);

    expect(agentFactory).toBeInstanceOf(AcpAgentPortFactoryAdapter);
    await module.close();
  });
});
