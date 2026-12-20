import { Injectable } from '@nestjs/common';

import { SqliteTransactionService } from '../../database/services/sqlite-transaction.service.js';
import type { IPreviewChoicePort, PreviewChoices } from '../ports/preview-choice.port.js';


type ChoiceRow = { readonly project: string; readonly service: string };

const SELECT_CHOICES = 'SELECT "project", "service" FROM "preview_choice" WHERE "conversation_id" = ?';
const SELECT_CHOICE = 'SELECT "service" FROM "preview_choice" WHERE "conversation_id" = ? AND "project" = ?';
const UPSERT_CHOICE = 'INSERT INTO "preview_choice" ("conversation_id", "project", "service") VALUES (?, ?, ?) ON CONFLICT ("conversation_id", "project") DO UPDATE SET "service" = excluded."service"';

@Injectable()
export class SqlitePreviewChoiceAdapter implements IPreviewChoicePort {
  private readonly listeners = new Set<(conversationId: string) => void>();

  constructor(private readonly transactions: SqliteTransactionService) {}

  async all(conversationId: string): Promise<PreviewChoices> {
    const rows = this.transactions.run(statements => statements.all<ChoiceRow>(SELECT_CHOICES, conversationId));
    return Object.fromEntries(rows.map(({ project, service }) => [project, service]));
  }

  async get(conversationId: string, project: string): Promise<string | null> {
    const row = this.transactions.run(statements => statements.get<{ readonly service: string }>(SELECT_CHOICE, conversationId, project));
    return row?.service ?? null;
  }

  async save(conversationId: string, project: string, service: string): Promise<void> {
    const changed = this.transactions.run((statements) => {
      if (statements.get<{ readonly service: string }>(SELECT_CHOICE, conversationId, project)?.service === service) {
        return false;
      }
      statements.run(UPSERT_CHOICE, conversationId, project, service);
      return true;
    });
    if (changed) {
      this.listeners.forEach(listener => listener(conversationId));
    }
  }

  onChange(listener: (conversationId: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
