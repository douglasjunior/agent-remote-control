import { CappedExpiringStore } from './capped-expiring-store.js';


describe('CappedExpiringStore', () => {
  let now: number;
  let store: CappedExpiringStore<string>;

  beforeEach(() => {
    now = 1_000;
    store = new CappedExpiringStore(2, () => now);
  });

  it('should hold a value until its lifetime has passed', () => {
    store.add('a', 'one', 100);

    expect(store.get('a')).toBe('one');
    now += 100;
    expect(store.get('a')).toBe('one');
    now += 1;
    expect(store.get('a')).toBeUndefined();
    expect(store.get('missing')).toBeUndefined();
  });

  it('should give a value once with take, expired or not', () => {
    store.add('a', 'one', 100);
    store.add('b', 'two', 100);

    expect(store.take('a')).toBe('one');
    expect(store.take('a')).toBeUndefined();
    now += 101;
    expect(store.take('b')).toBeUndefined();
    expect(store.get('b')).toBeUndefined();
  });

  it('should drop the expired values before the oldest when it is full', () => {
    store.add('short', 'one', 10);
    store.add('long', 'two', 1_000);
    now += 11;

    store.add('new', 'three', 1_000);

    expect(store.get('long')).toBe('two');
    expect(store.get('new')).toBe('three');
  });

  it('should drop the oldest added value when it is full of live ones', () => {
    store.add('first', 'one', 1_000);
    store.add('second', 'two', 1_000);

    store.add('third', 'three', 1_000);

    expect(store.get('first')).toBeUndefined();
    expect(store.get('second')).toBe('two');
    expect(store.get('third')).toBe('three');
  });

  it('should extend the lifetime of a value when renewed and ignore a missing one', () => {
    store.add('a', 'one', 100);
    now += 90;

    store.renew('a', 100);
    store.renew('missing', 100);
    now += 90;

    expect(store.get('a')).toBe('one');
    expect(store.get('missing')).toBeUndefined();
  });

  it('should forget everything when cleared', () => {
    store.add('a', 'one', 100);

    store.clear();

    expect(store.get('a')).toBeUndefined();
  });

  it('should read the clock of the process by default', () => {
    rs.useFakeTimers({ now: 5_000 });
    try {
      const real = new CappedExpiringStore<string>(1);
      real.add('a', 'one', 100);
      rs.setSystemTime(5_101);

      expect(real.get('a')).toBeUndefined();
    } finally {
      rs.useRealTimers();
    }
  });
});
