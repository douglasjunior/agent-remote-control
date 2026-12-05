import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { join } from 'node:path';

import { loadEnvironment } from './env-config.js';
import { HostSupervisorService } from './modules/host-supervisor/services/host-supervisor.service.js';
import { IAppLoggerPort } from './modules/logging/ports/app-logger.port.js';
import { IUserPathPort } from './modules/paths/ports/user-path.port.js';
import { DataDirectoryService } from './modules/paths/services/data-directory.service.js';
import { ServerEnvironmentService } from './modules/paths/services/server-environment.service.js';
import { applySavedRestartSettings, readSavedSettings } from './modules/settings/utils/boot-environment.util.js';
import { WayInService } from './modules/way-in/services/way-in.service.js';


async function bootstrap() {
  const logger = new Logger('Process');
  process.on('unhandledRejection', (reason) => {
    const message = reason instanceof Error ? reason.stack ?? reason.message : String(reason);
    logger.error(`unhandled_rejection: ${message}`);
  });

  // The env file loads once, here: loading it again would bring back a variable a saved empty setting removed.
  await loadEnvironment();
  // The settings saved for a restart take their variables' place before any module reads them, `AppModule` included.
  applySavedRestartSettings(readSavedSettings(join(new DataDirectoryService().resolve(), 'arc.sqlite')));
  const { AppModule } = await import('./app.module.js');

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get<IAppLoggerPort>(IAppLoggerPort));
  app.enableShutdownHooks();
  await app.get<IUserPathPort>(IUserPathPort, { strict: false }).refresh();
  const environment = app.get(ServerEnvironmentService, { strict: false });
  const supervisor = app.get(HostSupervisorService, { strict: false });
  supervisor.bindLifecycle(() => app.close(), code => process.exit(code));
  const port = environment.port();
  try {
    await app.listen(port, environment.host());
  } catch (error) {
    // An app that supervises the server picks a free port and sends it as a setting, which restarts the server.
    if (supervisor.reportListenFailure(error, port)) {
      return;
    }
    throw error;
  }
  await app.get(WayInService, { strict: false }).announce();
}
await bootstrap();
