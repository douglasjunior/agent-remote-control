import type { PushSubscriptionJson } from '@agent-remote-control/protocol/push';
import { Injectable } from '@nestjs/common';
import { DataSource, type Repository } from 'typeorm';

import { SqliteTransactionService } from '../../database/services/sqlite-transaction.service.js';
import { PushSubscriptionEntity } from '../entities/push-subscription.entity.js';
import type { IPushSubscriptionStorePort, PushFailure } from '../ports/push-subscription-store.port.js';


const UPSERT_SUBSCRIPTION = `
  INSERT INTO "push_subscription" ("endpoint", "p256dh", "auth", "created_at") VALUES (?, ?, ?, ?)
  ON CONFLICT ("endpoint") DO UPDATE SET "p256dh" = excluded."p256dh", "auth" = excluded."auth",
    "failure_count" = 0, "failing_since" = NULL`;

const COUNT_FAILURE = `
  UPDATE "push_subscription" SET "failure_count" = "failure_count" + 1, "failing_since" = COALESCE("failing_since", ?)
  WHERE "endpoint" = ?`;

@Injectable()
export class SqlitePushSubscriptionStoreAdapter implements IPushSubscriptionStorePort {
  private readonly subscriptions: Repository<PushSubscriptionEntity>;

  constructor(dataSource: DataSource, private readonly transactions: SqliteTransactionService) {
    this.subscriptions = dataSource.getRepository(PushSubscriptionEntity);
  }

  async save({ endpoint, keys }: PushSubscriptionJson): Promise<void> {
    this.transactions.run(statements => statements.run(UPSERT_SUBSCRIPTION, endpoint, keys.p256dh, keys.auth, new Date().toISOString()));
  }

  async remove(endpoint: string): Promise<void> {
    await this.subscriptions.delete({ endpoint });
  }

  async list(): Promise<readonly PushSubscriptionJson[]> {
    const rows = await this.subscriptions.find({ order: { createdAt: 'ASC', endpoint: 'ASC' } });
    return rows.map(row => ({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }));
  }

  async recordFailure(endpoint: string, at: Date): Promise<PushFailure | undefined> {
    return this.transactions.run((statements) => {
      if (statements.run(COUNT_FAILURE, at.toISOString(), endpoint) === 0) {
        return undefined;
      }
      const row = statements.get<{ count: number; since: string }>(
        'SELECT "failure_count" AS "count", "failing_since" AS "since" FROM "push_subscription" WHERE "endpoint" = ?',
        endpoint,
      )!;
      return { count: row.count, since: new Date(row.since) };
    });
  }

  async clearFailures(endpoint: string): Promise<void> {
    await this.subscriptions.update({ endpoint }, { failureCount: 0, failingSince: null });
  }
}
