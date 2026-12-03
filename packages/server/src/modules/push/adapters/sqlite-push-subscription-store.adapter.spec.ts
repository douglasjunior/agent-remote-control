import type { DataSource } from 'typeorm';

import { SqliteTransactionService } from '../../database/services/sqlite-transaction.service.js';
import { createInMemoryDataSource } from '../../database/testing/in-memory-data-source.js';

import { SqlitePushSubscriptionStoreAdapter } from './sqlite-push-subscription-store.adapter.js';


const phone = { endpoint: 'https://fcm.googleapis.com/fcm/send/phone', keys: { p256dh: 'p', auth: 'a' } };
const laptop = { endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/laptop', keys: { p256dh: 'p2', auth: 'a2' } };

describe('SqlitePushSubscriptionStoreAdapter', () => {
  let dataSource: DataSource;
  let store: SqlitePushSubscriptionStoreAdapter;

  beforeEach(async () => {
    dataSource = await createInMemoryDataSource();
    store = new SqlitePushSubscriptionStoreAdapter(dataSource, new SqliteTransactionService(dataSource));
  });

  afterEach(async () => {
    await dataSource.destroy();
  });

  it('should start with no subscription and list them in the order they came', async () => {
    await expect(store.list()).resolves.toEqual([]);

    await store.save(phone);
    await store.save(laptop);

    await expect(store.list()).resolves.toEqual([phone, laptop]);
  });

  it('should keep one subscription per endpoint, with the latest keys and no failure', async () => {
    await store.save(phone);
    await store.recordFailure(phone.endpoint, new Date());

    await store.save({ ...phone, keys: { p256dh: 'new', auth: 'new-auth' } });

    await expect(store.list()).resolves.toEqual([{ ...phone, keys: { p256dh: 'new', auth: 'new-auth' } }]);
    expect(await dataSource.query('SELECT "failure_count" AS "count", "failing_since" AS "since" FROM "push_subscription"')).toEqual([{ count: 0, since: null }]);
  });

  it('should remove a subscription', async () => {
    await store.save(phone);
    await store.save(laptop);

    await store.remove(phone.endpoint);

    await expect(store.list()).resolves.toEqual([laptop]);
  });

  it('should count failures from the first one, until they are cleared', async () => {
    await store.save(phone);
    const first = new Date('2026-01-01T00:00:00.000Z');

    await expect(store.recordFailure(phone.endpoint, first)).resolves.toEqual({ count: 1, since: first });
    await expect(store.recordFailure(phone.endpoint, new Date('2026-01-01T00:05:00.000Z'))).resolves.toEqual({ count: 2, since: first });

    await store.clearFailures(phone.endpoint);

    await expect(store.recordFailure(phone.endpoint, new Date('2026-01-02T00:00:00.000Z'))).resolves.toEqual({ count: 1, since: new Date('2026-01-02T00:00:00.000Z') });
  });

  it('should not count a failure of a subscription it does not hold', async () => {
    await expect(store.recordFailure(phone.endpoint, new Date())).resolves.toBeUndefined();
  });
});
