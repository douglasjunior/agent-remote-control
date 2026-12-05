import { INativeNotification, Notifications, NotifyMessage } from './notifications.js';


class FakeNotification implements INativeNotification {
  shown = false;
  click: () => void = () => undefined;
  close: () => void = () => undefined;

  constructor(readonly title: string, readonly body: string) {}

  onClick(listener: () => void) {
    this.click = listener;
  }

  onClose(listener: () => void) {
    this.close = listener;
  }

  show() {
    this.shown = true;
  }
}

const MESSAGE: NotifyMessage = { type: 'notify', title: 'Question', body: 'Pick one', conversationId: 'c 1' };

function create(options: { supported?: boolean; showing?: boolean } = {}) {
  const created: FakeNotification[] = [];
  const opened: string[] = [];
  const logged: string[] = [];
  const notifications = new Notifications({
    isSupported: () => options.supported ?? true,
    create: (title, body) => {
      const notification = new FakeNotification(title, body);
      created.push(notification);
      return notification;
    },
    isShowingConversation: id => (options.showing ?? false) && id === 'c 1',
    open: path => opened.push(path),
    log: text => logged.push(text),
  });
  return { notifications, created, opened, logged };
}

describe('Notifications', () => {
  it('should log that a notification was requested and shown, without its text', () => {
    const { notifications, logged } = create();

    notifications.notify(MESSAGE);

    expect(logged).toEqual(['Notification requested by the server', 'Notification shown']);
  });

  it('should log why a notification was skipped', () => {
    const unsupported = create({ supported: false });
    unsupported.notifications.notify(MESSAGE);
    const showing = create({ showing: true });
    showing.notifications.notify(MESSAGE);

    expect(unsupported.logged).toEqual(['Notification requested by the server', 'Notification skipped: the system cannot show notifications']);
    expect(showing.logged).toEqual(['Notification requested by the server', 'Notification skipped: the window shows that conversation']);
  });

  it('should show the title and body and open the conversation on click', () => {
    const { notifications, created, opened } = create();

    notifications.notify(MESSAGE);
    created[0].click();

    expect(created).toHaveLength(1);
    expect([created[0].title, created[0].body, created[0].shown]).toEqual(['Question', 'Pick one', true]);
    expect(opened).toEqual(['/c/c%201']);
  });

  it('should stay silent while the window shows that conversation but not for another one', () => {
    const { notifications, created } = create({ showing: true });

    notifications.notify(MESSAGE);
    notifications.notify({ ...MESSAGE, conversationId: 'other' });

    expect(created).toHaveLength(1);
    expect(created[0].title).toBe('Question');
  });

  it('should stay silent where the system cannot show notifications', () => {
    const { notifications, created } = create({ supported: false });

    notifications.notify(MESSAGE);

    expect(created).toEqual([]);
  });

  it('should release a notification once it closes', () => {
    const { notifications, created } = create();

    notifications.notify(MESSAGE);
    created[0].close();

    expect(created[0].shown).toBe(true);
  });
});
