import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { join } from 'node:path';

import { PathsModule } from '../paths/paths.module.js';
import { DataDirectoryService } from '../paths/services/data-directory.service.js';
import { IFileSystemPort } from '../storage/ports/file-system.port.js';
import { StorageModule } from '../storage/storage.module.js';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from './constants/database-schema.constant.js';
import { LegacyJsonFilesService } from './services/legacy-json-files.service.js';
import { SqliteTransactionService } from './services/sqlite-transaction.service.js';


@Module({
  imports: [
    PathsModule,
    StorageModule,
    TypeOrmModule.forRootAsync({
      imports: [PathsModule, StorageModule],
      inject: [DataDirectoryService, IFileSystemPort],
      useFactory: async (dataDirectory: DataDirectoryService, fileSystem: IFileSystemPort) => {
        const directory = dataDirectory.resolve();
        const database = join(directory, 'arc.sqlite');
        await fileSystem.restrictToOwner([
          { path: directory, kind: 'directory', create: true },
          { path: database, kind: 'file', create: true },
          { path: `${database}-wal`, kind: 'file', create: false },
          { path: `${database}-shm`, kind: 'file', create: false },
        ]);
        return {
          type: 'better-sqlite3' as const,
          database,
          entities: DATABASE_ENTITIES,
          migrations: DATABASE_MIGRATIONS,
          migrationsRun: true,
          synchronize: false,
          enableWAL: true,
        };
      },
    }),
  ],
  providers: [
    LegacyJsonFilesService,
    SqliteTransactionService,
  ],
  exports: [LegacyJsonFilesService, TypeOrmModule, SqliteTransactionService],
})
export class DatabaseModule {}
