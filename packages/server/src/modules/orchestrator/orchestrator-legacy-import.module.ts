import { Module } from '@nestjs/common';

import { AgentDefinitionsModule } from '../agent-definitions/agent-definitions.module.js';
import { DatabaseModule } from '../database/database.module.js';
import type { ILegacyJsonImporterPort } from '../database/ports/legacy-json-importer.port.js';

import { JsonAgentSettingsImporterAdapter } from './adapters/json-agent-settings-importer.adapter.js';
import { JsonOpenWorkImporterAdapter } from './adapters/json-open-work-importer.adapter.js';
import { JsonPreferencesImporterAdapter } from './adapters/json-preferences-importer.adapter.js';
import { JsonSessionsImporterAdapter } from './adapters/json-sessions-importer.adapter.js';


/** The legacy JSON importers of the orchestrator's data, which the legacy import module composes. */
export const ORCHESTRATOR_LEGACY_IMPORTERS = Symbol('ORCHESTRATOR_LEGACY_IMPORTERS');

@Module({
  imports: [AgentDefinitionsModule, DatabaseModule],
  providers: [
    JsonPreferencesImporterAdapter,
    JsonAgentSettingsImporterAdapter,
    JsonSessionsImporterAdapter,
    JsonOpenWorkImporterAdapter,
    {
      provide: ORCHESTRATOR_LEGACY_IMPORTERS,
      useFactory: (...importers: ILegacyJsonImporterPort[]) => importers,
      inject: [JsonPreferencesImporterAdapter, JsonAgentSettingsImporterAdapter, JsonSessionsImporterAdapter, JsonOpenWorkImporterAdapter],
    },
  ],
  exports: [ORCHESTRATOR_LEGACY_IMPORTERS],
})
export class OrchestratorLegacyImportModule {}
