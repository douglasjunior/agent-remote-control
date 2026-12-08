import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { AppUpdateEvent } from './app-update.port.js';
import { MicrosoftStoreAppUpdateAdapter } from './microsoft-store-app-update.adapter.js';


function yamlValue(path: string, key: string): string {
  const match = new RegExp(`^\\s+${key}:\\s*(\\S+)\\s*$`, 'm').exec(readFileSync(join(import.meta.dirname, path), 'utf8'));
  if (!match) {
    throw new Error(`${path} has no ${key}`);
  }
  return match[1];
}

// The identity of the Store package and the product the release workflow submits to, so the adapter cannot drift from them.
const IDENTITY_NAME = yamlValue('../../electron-builder.yml', 'identityName');
const PRODUCT_ID = yamlValue('../../../../.github/workflows/desktop.yml', 'STORE_ID');

function catalog(...skus: string[][]) {
  return {
    Products: [
      {
        DisplaySkuAvailabilities: skus.map(names => ({
          Sku: { Properties: { Packages: names.map(PackageFullName => ({ PackageFullName })) } },
        })),
      },
    ],
  };
}

function storePackage(version: string, name = IDENTITY_NAME) {
  return `${name}_${version}_x64__nb5gby7j9ayz2`;
}

function create(answer: { ok?: boolean; status?: number; body?: unknown } = {}, currentVersion = '1.2.0') {
  const fetched: string[] = [];
  const opened: string[] = [];
  const events: AppUpdateEvent[] = [];
  const adapter = new MicrosoftStoreAppUpdateAdapter({
    currentVersion,
    fetch: async (url) => {
      fetched.push(url);
      return { ok: answer.ok ?? true, status: answer.status ?? 200, json: async () => answer.body };
    },
    deadline: () => new AbortController().signal,
    openExternal: async (url) => {
      opened.push(url);
    },
  });
  adapter.onEvent(event => events.push(event));
  return { adapter, fetched, opened, events };
}

describe('MicrosoftStoreAppUpdateAdapter', () => {
  it('should report the newer version the Store catalog of the app lists', async () => {
    const { adapter, fetched, events } = create({ body: catalog([storePackage('1.3.0.0')]) });

    await adapter.check();

    expect(adapter.delivery).toBe('store');
    expect(fetched).toEqual([`https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${PRODUCT_ID}&market=US&languages=en-us`]);
    expect(events).toEqual([{ kind: 'available', version: '1.3.0' }]);
  });

  it('should take the highest version among the packages of the app only', async () => {
    const { adapter, events } = create({
      body: catalog(
        [storePackage('1.2.9.0'), storePackage('9.0.0.0', 'Other.App'), 'unreadable'],
        [storePackage('1.10.0.0'), storePackage('1.4.0.0'), storePackage('beta', IDENTITY_NAME)],
      ),
    });

    await adapter.check();

    expect(events).toEqual([{ kind: 'available', version: '1.10.0' }]);
  });

  it.each([
    ['the same version', '1.2.0.0'],
    ['an older version', '1.1.9.0'],
  ])('should report nothing when the Store has %s', async (_name, version) => {
    const { adapter, events } = create({ body: catalog([storePackage(version)]) });

    await adapter.check();

    expect(events).toEqual([]);
  });

  it('should give up on a catalog that does not answer in time', async () => {
    const deadline = new AbortController();
    const deadlines: number[] = [];
    const adapter = new MicrosoftStoreAppUpdateAdapter({
      currentVersion: '1.2.0',
      fetch: (_url, { signal }) => new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason));
      }),
      deadline: (ms) => {
        deadlines.push(ms);
        return deadline.signal;
      },
      openExternal: async () => undefined,
    });

    const check = adapter.check();
    deadline.abort(new Error('The operation was aborted due to timeout'));

    await expect(check).rejects.toThrow('The operation was aborted due to timeout');
    expect(deadlines).toEqual([30_000]);
  });

  it('should fail a check the Store catalog refuses', async () => {
    const { adapter } = create({ ok: false, status: 503 });

    await expect(adapter.check()).rejects.toThrow('the Store catalog answered 503');
  });

  it.each([
    ['no product', { Products: [] }],
    ['no availabilities', { Products: [{}] }],
    ['not an object', 'text'],
  ])('should fail a check when the catalog has %s', async (_name, body) => {
    const { adapter } = create({ body });

    await expect(adapter.check()).rejects.toThrow('the Store catalog answered in an unexpected shape');
  });

  it('should fail a check when the catalog lists no package of the app', async () => {
    const { adapter } = create({ body: { Products: [{ DisplaySkuAvailabilities: [{ Sku: { Properties: {} } }] }] } });

    await expect(adapter.check()).rejects.toThrow(`the Store catalog lists no package of ${IDENTITY_NAME}`);
  });

  it('should fail a check when the running version cannot be read', async () => {
    const { adapter } = create({ body: catalog([storePackage('1.3.0.0')]) }, 'dev');

    await expect(adapter.check()).rejects.toThrow('the app version dev is not <major>.<minor>.<patch>');
  });

  it('should open the app\'s page in the Store to install, and download nothing itself', async () => {
    const { adapter, fetched, opened } = create();

    await adapter.download();
    await adapter.install();

    expect(fetched).toEqual([]);
    expect(opened).toEqual([`ms-windows-store://pdp/?productid=${PRODUCT_ID}`]);
  });
});
