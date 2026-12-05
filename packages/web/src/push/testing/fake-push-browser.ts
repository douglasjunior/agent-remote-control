/** The browser's push objects, which are external I/O: just enough of each for the code that subscribes. */

export class FakePushSubscription {
  readonly options: { applicationServerKey: BufferSource | null };
  readonly unsubscribe = rs.fn(async () => {
    this.owner.current = null;
    return true;
  });

  constructor(
    readonly endpoint: string,
    key: BufferSource | null,
    private readonly owner: FakePushManager,
  ) {
    this.options = { applicationServerKey: key };
  }

  toJSON() {
    return { endpoint: this.endpoint, keys: { p256dh: 'p256dh-key', auth: 'auth-secret' } };
  }
}

export class FakePushManager {
  current: FakePushSubscription | null = null;
  readonly subscribed: PushSubscriptionOptionsInit[] = [];
  private count = 0;

  makeSubscription(key: BufferSource | null): FakePushSubscription {
    this.count += 1;
    return new FakePushSubscription(`https://fcm.googleapis.com/fcm/send/device-${this.count}`, key, this);
  }

  async getSubscription(): Promise<FakePushSubscription | null> {
    return this.current;
  }

  async subscribe(options: PushSubscriptionOptionsInit): Promise<FakePushSubscription> {
    this.subscribed.push(options);
    this.current = this.makeSubscription(typeof options.applicationServerKey === 'string' ? null : options.applicationServerKey ?? null);
    return this.current;
  }
}

export class FakeServiceWorker {
  state = 'installing';
  private readonly listeners = new Set<() => void>();

  addEventListener(_type: 'statechange', listener: () => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: 'statechange', listener: () => void): void {
    this.listeners.delete(listener);
  }

  change(state: string): void {
    this.state = state;
    [...this.listeners].forEach(listener => listener());
  }
}

export class FakePushRegistration {
  readonly pushManager = new FakePushManager();
  active: object | null = null;
  installing: FakeServiceWorker | null = null;
  waiting: FakeServiceWorker | null = null;

  install(): FakeServiceWorker {
    this.installing = new FakeServiceWorker();
    return this.installing;
  }
}
