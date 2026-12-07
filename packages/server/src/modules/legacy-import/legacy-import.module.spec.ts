import { Inject, Injectable, Module, type OnModuleInit } from '@nestjs/common';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

import { createTestingModule } from '../../../test/testing-module.js';
import { DatabaseModule } from '../database/database.module.js';

import { LegacyImportModule } from './legacy-import.module.js';
import { LEGACY_IMPORT_DONE } from './services/legacy-json-import.service.js';


@Injectable()
class PromptsSeenOnInit implements OnModuleInit {
  prompts: unknown[] = [];

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    this.prompts = await this.dataSource.query('SELECT "prompt" FROM "prompt_history"');
  }
}

@Injectable()
class PromptsSeenOnCreation {
  constructor(@Inject(LEGACY_IMPORT_DONE) readonly done: void) {}
}

/** Lists the database module first and the legacy import last, so the order of the imports does not matter. */
@Module({ imports: [DatabaseModule, LegacyImportModule], providers: [PromptsSeenOnInit] })
class ReaderModule {}

describe('LegacyImportModule', () => {
  let dataDir: string;

  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), 'legacy-import-module-'));
    rs.stubEnv('DATA_DIR', dataDir);
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rmSync(dataDir, { recursive: true, force: true });
  });

  it('should import the legacy files before the modules that read the database start', async () => {
    mkdirSync(join(dataDir, 'web'));
    writeFileSync(join(dataDir, 'web', 'prompt-history.json'), '["imported"]');
    const module = await createTestingModule({ imports: [ReaderModule] }).compile();

    await module.init();

    expect(module.get(PromptsSeenOnInit).prompts).toEqual([{ prompt: 'imported' }]);
    expect(existsSync(join(dataDir, 'web', 'prompt-history.json'))).toBe(false);
    await module.close();
  });

  it('should have imported when a provider that waits for the import is created', async () => {
    mkdirSync(join(dataDir, 'web'));
    writeFileSync(join(dataDir, 'web', 'prompt-history.json'), '["imported"]');
    const module = await createTestingModule({ imports: [LegacyImportModule], providers: [PromptsSeenOnCreation] }).compile();

    expect(module.get(PromptsSeenOnCreation)).toBeDefined();
    expect(await module.get(DataSource).query('SELECT "prompt" FROM "prompt_history"')).toEqual([{ prompt: 'imported' }]);
    await module.close();
  });

  it('should import the conversations before their histories, upgrading the entries of earlier versions', async () => {
    const id = 'web-11111111-1111-4111-8111-111111111111';
    const at = '2026-01-01T00:00:00.000Z';
    mkdirSync(join(dataDir, 'web', 'history'), { recursive: true });
    writeFileSync(join(dataDir, 'web', 'conversations.json'), JSON.stringify([{ id, title: 'Old', createdAt: at, updatedAt: at }]));
    writeFileSync(join(dataDir, 'web', 'history', `${id}.json`), JSON.stringify([{ id: 'thought:1', at, type: 'thought', text: 'hmm' }]));
    const module = await createTestingModule({ imports: [LegacyImportModule] }).compile();

    await module.init();

    const dataSource = module.get(DataSource);
    expect(await dataSource.query('SELECT "importer" FROM "legacy_import" WHERE "importer" LIKE \'web-%\' ORDER BY "importer"')).toEqual([
      { importer: 'web-conversations' },
      { importer: 'web-histories' },
      { importer: 'web-prompt-history' },
    ]);
    expect(await dataSource.query('SELECT "payload" FROM "conversation_entry" WHERE "conversation_id" = ?', [id])).toEqual([{ payload: JSON.stringify({ id: 'thought:1', at, type: 'thought', text: 'hmm', role: 'CEO' }) }]);
    await module.close();
  });
});
