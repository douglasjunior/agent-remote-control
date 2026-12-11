import { Injectable, Logger } from '@nestjs/common';
import { DataSource, type Repository } from 'typeorm';

import { SqliteTransactionService } from '../../database/services/sqlite-transaction.service.js';
import { ProjectPreviewPortEntity } from '../entities/project-preview-port.entity.js';
import { ProjectPreviewEntity } from '../entities/project-preview.entity.js';
import type { ProjectPreview } from '../models/project-preview.model.js';
import type { IProjectPreviewPort } from '../ports/project-preview.port.js';
import { projectPreviewSchema } from '../utils/project-preview.util.js';


const SELECT_PREVIEW = 'SELECT "preview" FROM "project_preview" WHERE "project" = ?';

const UPSERT_PREVIEW = `
  INSERT INTO "project_preview" ("project", "preview") VALUES (?, ?)
  ON CONFLICT ("project") DO UPDATE SET "preview" = excluded."preview"`;

const UPSERT_PORT = `
  INSERT INTO "project_preview_port" ("project", "service", "port") VALUES (?, ?, ?)
  ON CONFLICT ("project", "service") DO UPDATE SET "port" = excluded."port"`;

@Injectable()
export class SqliteProjectPreviewAdapter implements IProjectPreviewPort {
  private readonly logger = new Logger(SqliteProjectPreviewAdapter.name);
  private readonly previews: Repository<ProjectPreviewEntity>;
  private readonly servicePorts: Repository<ProjectPreviewPortEntity>;
  private readonly listeners = new Set<(project: string) => void>();

  constructor(dataSource: DataSource, private readonly transactions: SqliteTransactionService) {
    this.previews = dataSource.getRepository(ProjectPreviewEntity);
    this.servicePorts = dataSource.getRepository(ProjectPreviewPortEntity);
  }

  /** A stored preview that no longer reads as one counts as none, which the agents record again. */
  async get(project: string): Promise<ProjectPreview | null> {
    const row = await this.previews.findOneBy({ project });
    return row === null ? null : this.parse(project, row.preview);
  }

  async save(project: string, preview: ProjectPreview): Promise<void> {
    await this.update(project, () => preview);
  }

  async update(project: string, change: (current: ProjectPreview | null) => ProjectPreview | undefined): Promise<ProjectPreview | undefined> {
    const saved = this.transactions.run((statements) => {
      const row = statements.get<{ readonly preview: string }>(SELECT_PREVIEW, project);
      const next = change(row === undefined ? null : this.parse(project, row.preview));
      if (next === undefined) {
        return undefined;
      }
      const names = next.services.map(service => service.name);
      statements.run(UPSERT_PREVIEW, project, JSON.stringify(next));
      statements.run(
        `DELETE FROM "project_preview_port" WHERE "project" = ? AND "service" NOT IN (${names.map(() => '?').join(', ')})`,
        project,
        ...names,
      );
      return next;
    });
    if (saved !== undefined) {
      this.listeners.forEach(listener => listener(project));
    }
    return saved;
  }

  async ports(project: string): Promise<ReadonlyMap<string, number>> {
    const rows = await this.servicePorts.findBy({ project });
    return new Map(rows.map(row => [row.service, row.port]));
  }

  async savePort(project: string, service: string, port: number): Promise<void> {
    await this.transactions.run(statements => statements.run(UPSERT_PORT, project, service, port));
  }

  onChange(listener: (project: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private parse(project: string, stored: string): ProjectPreview | null {
    const parsed = projectPreviewSchema.safeParse(parseJson(stored));
    if (!parsed.success) {
      this.logger.warn(`project_preview_unreadable: ${project}`);
      return null;
    }
    return parsed.data;
  }
}

/** The value of `text`, or `undefined` when it is not JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
