import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import type { ILegacyJsonImporterPort } from '../database/ports/legacy-json-importer.port.js';

import { JsonArtifactsImporterAdapter } from './adapters/json-artifacts-importer.adapter.js';


/** The legacy JSON importers of the board, which the legacy import module composes. */
export const ARTIFACTS_LEGACY_IMPORTERS = Symbol('ARTIFACTS_LEGACY_IMPORTERS');

@Module({
  imports: [DatabaseModule],
  providers: [
    JsonArtifactsImporterAdapter,
    {
      provide: ARTIFACTS_LEGACY_IMPORTERS,
      useFactory: (...importers: ILegacyJsonImporterPort[]) => importers,
      inject: [JsonArtifactsImporterAdapter],
    },
  ],
  exports: [ARTIFACTS_LEGACY_IMPORTERS],
})
export class ArtifactsLegacyImportModule {}
