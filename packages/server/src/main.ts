import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module.js';
import { IAppLoggerPort } from './modules/logging/ports/app-logger.port.js';
import { ServerEnvironmentService } from './modules/paths/services/server-environment.service.js';
import { StartupBannerService } from './modules/startup-banner/services/startup-banner.service.js';


async function bootstrap() {
  const logger = new Logger('Process');
  process.on('unhandledRejection', (reason) => {
    const message = reason instanceof Error ? reason.stack ?? reason.message : String(reason);
    logger.error(`unhandled_rejection: ${message}`);
  });

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get<IAppLoggerPort>(IAppLoggerPort));
  app.enableShutdownHooks();
  await app.listen(app.get(ServerEnvironmentService, { strict: false }).port());
  await app.get(StartupBannerService, { strict: false }).announce();
}
await bootstrap();
