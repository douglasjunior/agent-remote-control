import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module.js';
import { HostSupervisorService } from './modules/host-supervisor/services/host-supervisor.service.js';
import { IAppLoggerPort } from './modules/logging/ports/app-logger.port.js';
import { IUserPathPort } from './modules/paths/ports/user-path.port.js';
import { ServerEnvironmentService } from './modules/paths/services/server-environment.service.js';
import { WayInService } from './modules/way-in/services/way-in.service.js';


async function bootstrap() {
  const logger = new Logger('Process');
  process.on('unhandledRejection', (reason) => {
    const message = reason instanceof Error ? reason.stack ?? reason.message : String(reason);
    logger.error(`unhandled_rejection: ${message}`);
  });

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get<IAppLoggerPort>(IAppLoggerPort));
  app.enableShutdownHooks();
  await app.get<IUserPathPort>(IUserPathPort, { strict: false }).refresh();
  const environment = app.get(ServerEnvironmentService, { strict: false });
  const supervisor = app.get(HostSupervisorService, { strict: false });
  supervisor.bindShutdown(() => app.close(), code => process.exit(code));
  const port = environment.port();
  try {
    await app.listen(port, environment.host());
  } catch (error) {
    supervisor.reportListenFailure(error, port);
    throw error;
  }
  await app.get(WayInService, { strict: false }).announce();
}
await bootstrap();
