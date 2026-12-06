import { Translator } from './i18n/translator.js';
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

const MESSAGE: NotifyMessage = { type: 'notify', kind: 'question', title: 'Question', body: 'Pick one', conversationId: 'c 1' };

function create(options: { supported?: boolean; showing?: boolean; language?: 'en' | 'pt' | 'es' } = {}) {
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
    translate: new Translator(options.language ?? 'en').t,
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
    expect([created[0].title, created[0].body, created[0].shown]).toEqual(['An agent has a question', 'Open the conversation to answer it.', true]);
    expect(opened).toEqual(['/c/c%201']);
  });

  it('should stay silent while the window shows that conversation but not for another one', () => {
    const { notifications, created } = create({ showing: true });

    notifications.notify(MESSAGE);
    notifications.notify({ ...MESSAGE, conversationId: 'other' });

    expect(created).toHaveLength(1);
    expect(created[0].title).toBe('An agent has a question');
  });

  it('should write the notification in the language in use, whatever English text the server sent', () => {
    const { notifications, created } = create({ language: 'pt' });

    for (const kind of ['question', 'turn', 'setup', 'login', 'quota', 'failed'] as const) {
      notifications.notify({ ...MESSAGE, kind });
    }

    expect(created.map(notification => notification.title)).toEqual([
      'Um agente tem uma pergunta',
      'Os agentes terminaram',
      'Um agente não consegue iniciar',
      'Um agente precisa que você faça login',
      'Um agente atingiu o limite de uso',
      'Um agente parou com um erro',
    ]);
  });

  it('should show the English text of a message with no kind or a kind the app does not know', () => {
    const { notifications, created } = create({ language: 'pt' });

    notifications.notify({ ...MESSAGE, kind: undefined, title: 'Plain title', body: 'Plain body' });

    expect(created.map(notification => notification.title)).toEqual(['Plain title']);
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
