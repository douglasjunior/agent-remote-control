import type { StoredVariable } from '../../projects/ports/project-variables.port.js';
import { StubProjectPreviewPort, StubProjectVariablesPort } from '../../projects/testing/stub-project-ports.js';

import { PreviewVariablesService } from './preview-variables.service.js';


function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('PreviewVariablesService', () => {
  let port: StubProjectVariablesPort;
  let variables: PreviewVariablesService;

  beforeEach(() => {
    port = new StubProjectVariablesPort(new StubProjectPreviewPort());
    variables = new PreviewVariablesService(port);
  });

  afterEach(() => {
    rs.restoreAllMocks();
  });

  async function store(project: string, service: string, values: Record<string, string>): Promise<void> {
    await port.update(project, () => ({
      change: { services: [service], rows: Object.entries(values).map(([key, value]) => ({ service, key, value })) },
      result: undefined,
    }));
  }

  it('should give a service the variables that have a value, after the project loads', async () => {
    await store('shop', 'web', { STRIPE_KEY: 'sk_test', EMPTY: '' });

    await variables.load('shop');

    expect(variables.of('shop', 'web')).toEqual({ STRIPE_KEY: 'sk_test' });
    expect(variables.of('shop', 'ghost')).toEqual({});
    expect(variables.of('unknown', 'web')).toEqual({});
  });

  it('should share one read between the loads that arrive while it reads', async () => {
    const read = rs.spyOn(port, 'all');

    await Promise.all([variables.load('shop'), variables.load('shop')]);

    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith('shop');
  });

  it('should load each project on its own', async () => {
    const read = rs.spyOn(port, 'all');

    await variables.load('shop');
    await variables.load('notes');

    expect(read.mock.calls).toEqual([['shop'], ['notes']]);
  });

  it('should know a project from its first read until the end, and hold its snapshot once read', async () => {
    const first = deferred<readonly StoredVariable[]>();
    rs.spyOn(port, 'all').mockReturnValueOnce(first.promise);

    expect([variables.isKnown('shop'), variables.isLoaded('shop')]).toEqual([false, false]);
    const loading = variables.load('shop');
    expect([variables.isKnown('shop'), variables.isLoaded('shop')]).toEqual([true, false]);
    first.resolve([]);
    await loading;

    expect([variables.isKnown('shop'), variables.isLoaded('shop')]).toEqual([true, true]);
  });

  it('should read again when a read failed', async () => {
    rs.spyOn(port, 'all').mockRejectedValueOnce(new Error('database is locked'));

    await expect(variables.load('shop')).rejects.toThrow('database is locked');
    await expect(variables.load('shop')).resolves.toBeUndefined();
    expect(variables.isLoaded('shop')).toBe(true);
  });

  it.each([
    ['ends after', 'newer first'],
    ['ends before', 'older first'],
  ] as const)('should keep the newest snapshot when a read that started earlier %s a later one', async (_, order) => {
    const older = deferred<readonly StoredVariable[]>();
    const newer = deferred<readonly StoredVariable[]>();
    rs.spyOn(port, 'all').mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);

    const first = variables.refresh('shop');
    const second = variables.refresh('shop');
    const [early, late] = order === 'newer first' ? [newer, older] : [older, newer];
    early.resolve([{ service: 'web', key: 'K', value: order === 'newer first' ? 'new-value' : 'old-value' }]);
    await (order === 'newer first' ? second : first);
    late.resolve([{ service: 'web', key: 'K', value: order === 'newer first' ? 'old-value' : 'new-value' }]);
    const changed = await Promise.all([first, second]);

    expect(variables.of('shop', 'web')).toEqual({ K: 'new-value' });
    expect(changed.filter(Boolean)).toHaveLength(order === 'newer first' ? 1 : 2);
    expect(variables.maskerOf('shop').mask('old-value new-value')).toBe('old-value •••');
  });

  it('should tell whether a refresh changed the masked texts', async () => {
    await store('shop', 'web', { API_KEY: 's3cret-value' });
    await variables.load('shop');

    await store('shop', 'web', { API_KEY: 's3cret-value', NEW_KEY: '' });
    await store('shop', 'hidden', { SHORT: 'abc' });
    const unchanged = await variables.refresh('shop');
    await store('shop', 'hidden', { SHORT: 'abc', OTHER: 'other-secret' });
    const changed = await variables.refresh('shop');

    expect([unchanged, changed]).toEqual([false, true]);
  });

  it('should mask the values of every service of the project, hidden ones included, and nothing of another project', async () => {
    await store('shop', 'web', { API_KEY: 's3cret-value' });
    await store('shop', 'mysql', { PASSWORD: 'hidden-password' });
    await store('notes', 'web', { API_KEY: 'notes-secret' });

    await variables.load('shop');

    expect(variables.maskerOf('shop').mask('s3cret-value hidden-password notes-secret')).toBe('••• ••• notes-secret');
    expect(variables.maskerOf('shop')).toBe(variables.maskerOf('shop'));
  });
});
