import { Injectable } from '@nestjs/common';
import { DataSource, type Repository } from 'typeorm';

import { SqliteTransactionService } from '../../database/services/sqlite-transaction.service.js';
import { ProjectSettingsEntity } from '../entities/project-settings.entity.js';
import { EMPTY_PROJECT_SETTINGS, type ProjectSettings } from '../models/project-settings.model.js';
import type { IProjectSettingsPort } from '../ports/project-settings.port.js';


const UPSERT_PROJECT_SETTINGS = `
  INSERT INTO "project_settings" ("project", "setup_command", "dev_command", "build_command", "output_dir", "working_dir", "preview_port") VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT ("project") DO UPDATE SET "setup_command" = excluded."setup_command", "dev_command" = excluded."dev_command",
    "build_command" = excluded."build_command", "output_dir" = excluded."output_dir",
    "working_dir" = excluded."working_dir", "preview_port" = excluded."preview_port"`;

const COMMAND_FIELDS = ['setupCommand', 'devCommand', 'buildCommand', 'outputDir', 'workingDir'] as const;

type SettingsRow = {
  setup_command: string | null;
  dev_command: string | null;
  build_command: string | null;
  output_dir: string | null;
  working_dir: string | null;
  preview_port: number | null;
};

@Injectable()
export class SqliteProjectSettingsAdapter implements IProjectSettingsPort {
  private readonly rows: Repository<ProjectSettingsEntity>;
  private readonly listeners = new Set<(project: string) => void>();

  constructor(dataSource: DataSource, private readonly transactions: SqliteTransactionService) {
    this.rows = dataSource.getRepository(ProjectSettingsEntity);
  }

  async get(project: string): Promise<ProjectSettings> {
    const row = await this.rows.findOneBy({ project });
    return row === null
      ? EMPTY_PROJECT_SETTINGS
      : {
        setupCommand: row.setupCommand,
        devCommand: row.devCommand,
        buildCommand: row.buildCommand,
        outputDir: row.outputDir,
        workingDir: row.workingDir,
        previewPort: row.previewPort,
      };
  }

  onCommandsChange(listener: (project: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async save(project: string, change: Partial<ProjectSettings>): Promise<void> {
    await this.transactions.run((statements) => {
      const current = statements.get<SettingsRow>(
        'SELECT "setup_command", "dev_command", "build_command", "output_dir", "working_dir", "preview_port" FROM "project_settings" WHERE "project" = ?',
        project,
      );
      statements.run(
        UPSERT_PROJECT_SETTINGS,
        project,
        change.setupCommand === undefined ? current?.setup_command ?? null : change.setupCommand,
        change.devCommand === undefined ? current?.dev_command ?? null : change.devCommand,
        change.buildCommand === undefined ? current?.build_command ?? null : change.buildCommand,
        change.outputDir === undefined ? current?.output_dir ?? null : change.outputDir,
        change.workingDir === undefined ? current?.working_dir ?? null : change.workingDir,
        change.previewPort === undefined ? current?.preview_port ?? null : change.previewPort,
      );
    });
    if (COMMAND_FIELDS.some(field => change[field] !== undefined)) {
      this.listeners.forEach(listener => listener(project));
    }
  }
}
