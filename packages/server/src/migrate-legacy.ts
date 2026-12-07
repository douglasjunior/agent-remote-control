import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { loadEnvironment } from './env-config.js';
import { LegacyImportModule } from './modules/legacy-import/legacy-import.module.js';


/** Imports the legacy JSON files of `DATA_DIR` without starting the server, as its boot would. */
@Module({
  imports: [loadEnvironment(), LegacyImportModule],
})
class MigrateLegacyModule {}

const app = await NestFactory.createApplicationContext(MigrateLegacyModule);
await app.close();
