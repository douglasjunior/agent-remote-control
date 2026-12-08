import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { loadEnvironment } from './env-config.js';
import { HostSupervisorService } from './modules/host-supervisor/services/host-supervisor.service.js';
import { IAppLoggerPort } from './modules/logging/ports/app-logger.port.js';
import { consoleColors } from './modules/logging/utils/console-colors.util.js';
import { IUserPathPort } from './modules/paths/ports/user-path.port.js';
import { ServerEnvironmentService } from './modules/paths/services/server-environment.service.js';
import { WayInService } from './modules/way-in/services/way-in.service.js';


async function bootstrap() {
  // What is logged before the app's logger takes over, a failed boot included, follows the same color rule.
  Logger.overrideLogger(new ConsoleLogger({ colors: consoleColors() }));
  const logger = new Logger('Process');
  process.on('unhandledRejection', (reason) => {
    const message = reason instanceof Error ? reason.stack ?? reason.message : String(reason);
    logger.error(`unhandled_rejection: ${message}`);
  });

  // The env file loads once, here: loading it again would bring back a variable a saved empty setting removed.
  await loadEnvironment();
  const { AppModule } = await import('./app.module.js');

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get<IAppLoggerPort>(IAppLoggerPort));
  app.enableShutdownHooks();
  // Merging the user's PATH reads a login shell, which can take seconds; what needs it awaits `settled()`.
  app.get<IUserPathPort>(IUserPathPort, { strict: false }).refresh().catch(error => logger.error(`user_path_refresh_failed: ${error instanceof Error ? error.message : String(error)}`));
  const environment = app.get(ServerEnvironmentService, { strict: false });
  const supervisor = app.get(HostSupervisorService, { strict: false });
  supervisor.bindLifecycle(() => app.close(), code => process.exit(code));
  await app.listen(environment.port(), environment.host());
  supervisor.reportListening();
  await app.get(WayInService, { strict: false }).announce();
}
await bootstrap();
