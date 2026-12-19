import { Injectable } from '@nestjs/common';

import { type SqliteStatements, SqliteTransactionService } from '../../database/services/sqlite-transaction.service.js';
import type { IProjectVariablesPort, StoredVariable, VariablesContext, VariablesDecision } from '../ports/project-variables.port.js';
import { parseStoredPreview } from '../utils/stored-preview.util.js';


const SELECT_PREVIEW = 'SELECT "preview" FROM "project_preview" WHERE "project" = ?';
const SELECT_VARIABLES = 'SELECT "service", "key", "value" FROM "project_service_variable" WHERE "project" = ? ORDER BY "service", "key"';
const INSERT_VARIABLE = 'INSERT INTO "project_service_variable" ("project", "service", "key", "value") VALUES (?, ?, ?, ?)';

function contextOf(statements: SqliteStatements, project: string): VariablesContext {
  const row = statements.get<{ readonly preview: string }>(SELECT_PREVIEW, project);
  return {
    preview: row === undefined ? null : parseStoredPreview(row.preview),
    stored: statements.all<StoredVariable>(SELECT_VARIABLES, project),
  };
}

@Injectable()
export class SqliteProjectVariablesAdapter implements IProjectVariablesPort {
  private readonly listeners = new Set<(project: string) => void>();

  constructor(private readonly transactions: SqliteTransactionService) {}

  async all(project: string): Promise<readonly StoredVariable[]> {
    return this.transactions.run(statements => statements.all<StoredVariable>(SELECT_VARIABLES, project));
  }

  async read<Result>(project: string, read: (context: VariablesContext) => Result): Promise<Result> {
    return this.transactions.run(statements => read(contextOf(statements, project)));
  }

  async update<Result>(project: string, decide: (context: VariablesContext) => VariablesDecision<Result>): Promise<Result> {
    const decision = this.transactions.run((statements) => {
      const decided = decide(contextOf(statements, project));
      const { change } = decided;
      if (change !== undefined) {
        if (change.services.length > 0) {
          statements.run(
            `DELETE FROM "project_service_variable" WHERE "project" = ? AND "service" IN (${change.services.map(() => '?').join(', ')})`,
            project,
            ...change.services,
          );
        }
        for (const { service, key, value } of change.rows) {
          statements.run(INSERT_VARIABLE, project, service, key, value);
        }
      }
      return decided;
    });
    if (decision.change !== undefined) {
      this.listeners.forEach(listener => listener(project));
    }
    return decision.result;
  }

  onChange(listener: (project: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
