import { rememberHost } from '../test/host-fixtures.js';

import { displayName, KnownHostStore } from './known-hosts.js';


describe('KnownHostStore', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should list the hosts whose fingerprint this browser pinned, with their names, ordered by the name shown', () => {
    const first = rememberHost(1, { name: 'Office' });
    const second = rememberHost(40, { name: 'Home' });
    const unnamed = rememberHost(80);

    expect(new KnownHostStore().list()).toEqual([
      { ...unnamed, name: null, hasToken: true },
      { ...second, name: 'Home', hasToken: true },
      { ...first, name: 'Office', hasToken: true },
    ]);
  });

  it('should tell a host whose token was cleared from one that keeps it', () => {
    rememberHost(1, { token: null });

    expect(new KnownHostStore().list()[0]).toMatchObject({ hasToken: false });
  });

  it('should ignore a fingerprint that does not derive its instance id, and a token without a fingerprint', () => {
    const { instanceId } = rememberHost(1);
    localStorage.setItem(`arc.remote.${instanceId}.fingerprint`, `B${'A'.repeat(42)}`);
    localStorage.setItem(`arc.accessToken.${'f'.repeat(20)}`, 'token');
    localStorage.setItem('arc.accessToken', 'local');

    expect(new KnownHostStore().list()).toEqual([]);
  });

  it('should name a host, trimming the name, and give the default name back for an empty one', () => {
    const { instanceId } = rememberHost(1);
    const store = new KnownHostStore();

    store.rename(instanceId, '  Office PC  ');
    expect(store.list()[0].name).toBe('Office PC');
    expect(displayName(store.list()[0])).toBe('Office PC');

    store.rename(instanceId, '   ');
    expect(store.list()[0].name).toBeNull();
    expect(displayName(store.list()[0])).toBe(`Computer ${instanceId.slice(0, 6)}`);
  });

  it('should cut a name at 60 characters', () => {
    const { instanceId } = rememberHost(1);
    const store = new KnownHostStore();

    store.rename(instanceId, 'x'.repeat(100));

    expect(store.list()[0].name).toHaveLength(60);
  });

  it('should forget the token, the fingerprint and the name of a removed host only', () => {
    const removed = rememberHost(1, { name: 'Office' });
    const kept = rememberHost(40);
    const store = new KnownHostStore();

    store.remove(removed.instanceId);

    expect(store.list().map(host => host.instanceId)).toEqual([kept.instanceId]);
    expect(localStorage.getItem(`arc.accessToken.${removed.instanceId}`)).toBeNull();
    expect(localStorage.getItem(`arc.remote.${removed.instanceId}.name`)).toBeNull();
  });

  it('should stay empty and keep working when storage is blocked', () => {
    rememberHost(1);
    rs.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new Error('blocked');
    });
    rs.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    rs.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    rs.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const store = new KnownHostStore();

    expect(store.list()).toEqual([]);
    expect(() => store.rename('0'.repeat(20), 'Office')).not.toThrow();
    expect(() => store.rename('0'.repeat(20), '')).not.toThrow();
    expect(() => store.remove('0'.repeat(20))).not.toThrow();
  });

  it('should read a name as absent when storage refuses it', () => {
    const { instanceId } = rememberHost(1, { name: 'Office' });
    const getItem = Storage.prototype.getItem;
    rs.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
      if (key.endsWith('.name')) {
        throw new Error('blocked');
      }
      return getItem.call(this, key);
    });

    expect(new KnownHostStore().list()[0]).toMatchObject({ instanceId, name: null });
  });
});
