import { Module } from '@nestjs/common';

import { AgentDefinitionsModule } from '../agent-definitions/agent-definitions.module.js';
import { DatabaseModule } from '../database/database.module.js';
import type { ILegacyJsonImporterPort } from '../database/ports/legacy-json-importer.port.js';

import { JsonConversationsImporterAdapter } from './adapters/json-conversations-importer.adapter.js';
import { JsonHistoriesImporterAdapter } from './adapters/json-histories-importer.adapter.js';
import { JsonPromptHistoryImporterAdapter } from './adapters/json-prompt-history-importer.adapter.js';
import { LegacyConversationEntryUpgraderService } from './services/legacy-conversation-entry-upgrader.service.js';


/** The legacy JSON importers of the web channel's data, which the legacy import module composes. */
export const WEB_LEGACY_IMPORTERS = Symbol('WEB_LEGACY_IMPORTERS');

@Module({
  imports: [AgentDefinitionsModule, DatabaseModule],
  providers: [
    LegacyConversationEntryUpgraderService,
    JsonConversationsImporterAdapter,
    JsonHistoriesImporterAdapter,
    JsonPromptHistoryImporterAdapter,
    {
      provide: WEB_LEGACY_IMPORTERS,
      useFactory: (...importers: ILegacyJsonImporterPort[]) => importers,
      inject: [JsonConversationsImporterAdapter, JsonHistoriesImporterAdapter, JsonPromptHistoryImporterAdapter],
    },
  ],
  exports: [WEB_LEGACY_IMPORTERS],
})
export class WebLegacyImportModule {}
