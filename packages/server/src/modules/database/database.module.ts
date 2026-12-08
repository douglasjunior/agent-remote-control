import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { join } from 'node:path';

import { PathsModule } from '../paths/paths.module.js';
import { DataDirectoryService } from '../paths/services/data-directory.service.js';
import { StorageModule } from '../storage/storage.module.js';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from './constants/database-schema.constant.js';
import { LegacyJsonFilesService } from './services/legacy-json-files.service.js';
import { SqliteTransactionService } from './services/sqlite-transaction.service.js';


@Module({
  imports: [
    PathsModule,
    StorageModule,
    TypeOrmModule.forRootAsync({
      imports: [PathsModule],
      inject: [DataDirectoryService],
      useFactory: (dataDirectory: DataDirectoryService) => ({
        type: 'better-sqlite3',
        database: join(dataDirectory.resolve(), 'arc.sqlite'),
        entities: DATABASE_ENTITIES,
        migrations: DATABASE_MIGRATIONS,
        migrationsRun: true,
        synchronize: false,
        enableWAL: true,
      }),
    }),
  ],
  providers: [
    LegacyJsonFilesService,
    SqliteTransactionService,
  ],
  exports: [LegacyJsonFilesService, TypeOrmModule, SqliteTransactionService],
})
export class DatabaseModule {}
