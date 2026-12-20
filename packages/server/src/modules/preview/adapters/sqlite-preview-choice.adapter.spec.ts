import { DataSource } from 'typeorm';

import { SqliteTransactionService } from '../../database/services/sqlite-transaction.service.js';
import { createInMemoryDataSource } from '../../database/testing/in-memory-data-source.js';

import { SqlitePreviewChoiceAdapter } from './sqlite-preview-choice.adapter.js';


describe('SqlitePreviewChoiceAdapter', () => {
  let dataSource: DataSource;
  let choices: SqlitePreviewChoiceAdapter;

  beforeEach(async () => {
    dataSource = await createInMemoryDataSource();
    choices = new SqlitePreviewChoiceAdapter(new SqliteTransactionService(dataSource));
  });

  afterEach(async () => {
    await dataSource.destroy();
  });

  it('should know no choice of a conversation that chose nothing', async () => {
    await expect(choices.all('web-1')).resolves.toEqual({});
    await expect(choices.get('web-1', 'shop')).resolves.toBeNull();
  });

  it('should keep one service per project and conversation, replacing the one chosen before', async () => {
    await choices.save('web-1', 'shop', 'store');
    await choices.save('web-1', 'blog', 'site');
    await choices.save('web-1', 'shop', 'admin');
    await choices.save('web-2', 'shop', 'store');

    await expect(choices.all('web-1')).resolves.toEqual({ shop: 'admin', blog: 'site' });
    await expect(choices.get('web-1', 'shop')).resolves.toBe('admin');
    await expect(choices.get('web-2', 'shop')).resolves.toBe('store');
  });

  it('should tell the listeners the conversation of a change, and nothing for the choice it already holds', async () => {
    const heard: string[] = [];
    const unsubscribe = choices.onChange(conversationId => heard.push(conversationId));

    await choices.save('web-1', 'shop', 'store');
    await choices.save('web-1', 'shop', 'store');
    await choices.save('web-2', 'shop', 'admin');
    await choices.save('web-1', 'shop', 'admin');
    unsubscribe();
    await choices.save('web-1', 'shop', 'store');

    expect(heard).toEqual(['web-1', 'web-2', 'web-1']);
  });

  it('should keep a choice for a conversation id that has no conversation row', async () => {
    await choices.save('discord-9', 'shop', 'store');

    await expect(choices.get('discord-9', 'shop')).resolves.toBe('store');
  });
});
