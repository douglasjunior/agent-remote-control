import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { loadEnvironment } from './env-config.js';
import { IUserShellPort } from './modules/child-processes/ports/user-shell.port.js';
import { HostSupervisorService } from './modules/host-supervisor/services/host-supervisor.service.js';
import { IAppLoggerPort } from './modules/logging/ports/app-logger.port.js';
import { consoleColors } from './modules/logging/utils/console-colors.util.js';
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
  const supervisor = app.get(HostSupervisorService, { strict: false });
  supervisor.bindLifecycle(() => app.close(), code => process.exit(code));
  // Commands run in the user's shell and with its variables, so the server takes requests only once it has read them.
  await app.get<IUserShellPort>(IUserShellPort, { strict: false }).refresh().catch(error => logger.error(`user_shell_refresh_failed: ${error instanceof Error ? error.message : String(error)}`));
  const environment = app.get(ServerEnvironmentService, { strict: false });
  await app.listen(environment.port(), environment.host());
  supervisor.reportListening();
  await app.get(WayInService, { strict: false }).announce();
}
await bootstrap();
