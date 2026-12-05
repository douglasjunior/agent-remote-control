import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { loadEnvironment } from './env-config.js';
import { AgentModule } from './modules/agent/agent.module.js';
import { InstallListedAgentsUseCase } from './modules/agent/use-cases/install-listed-agents.use-case.js';


/** Installs the agents `ARC_AGENTS` lists without starting the server, as the Docker entrypoint does on start. */
@Module({
  imports: [loadEnvironment(), AgentModule],
})
class InstallAgentsModule {}

const app = await NestFactory.createApplicationContext(InstallAgentsModule);
try {
  await app.get(InstallListedAgentsUseCase).execute(process.env.ARC_AGENTS ?? '', { update: process.env.ARC_AGENTS_UPDATE === 'true' });
} finally {
  await app.close();
}
