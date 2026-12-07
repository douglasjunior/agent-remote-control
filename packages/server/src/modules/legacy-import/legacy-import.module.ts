import { Module } from '@nestjs/common';

import { ARTIFACTS_LEGACY_IMPORTERS, ArtifactsLegacyImportModule } from '../artifacts/artifacts-legacy-import.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { ILegacyJsonImporterPort } from '../database/ports/legacy-json-importer.port.js';
import { ORCHESTRATOR_LEGACY_IMPORTERS, OrchestratorLegacyImportModule } from '../orchestrator/orchestrator-legacy-import.module.js';
import { WEB_LEGACY_IMPORTERS, WebLegacyImportModule } from '../web/web-legacy-import.module.js';

import { LegacyJsonImportService } from './services/legacy-json-import.service.js';


const LEGACY_IMPORT_DONE = Symbol('LEGACY_IMPORT_DONE');

/**
 * Imports the legacy JSON files of `DATA_DIR` while the providers are created. Nest creates every provider, the
 * asynchronous ones awaited, before it calls any `onModuleInit` or `onApplicationBootstrap`, so the rows are in the
 * database before any module that reads the database starts, whatever the order of the modules.
 */
@Module({
  imports: [ArtifactsLegacyImportModule, DatabaseModule, OrchestratorLegacyImportModule, WebLegacyImportModule],
  providers: [
    {
      provide: ILegacyJsonImporterPort,
      useFactory: (...lists: ILegacyJsonImporterPort[][]) => lists.flat(),
      inject: [WEB_LEGACY_IMPORTERS, ORCHESTRATOR_LEGACY_IMPORTERS, ARTIFACTS_LEGACY_IMPORTERS],
    },
    LegacyJsonImportService,
    {
      provide: LEGACY_IMPORT_DONE,
      useFactory: (service: LegacyJsonImportService) => service.importAll(),
      inject: [LegacyJsonImportService],
    },
  ],
})
export class LegacyImportModule {}
