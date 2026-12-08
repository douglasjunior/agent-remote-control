import { ServerToAppMessage } from '@agent-remote-control/protocol/supervisor-message';

import type { Translate } from './i18n/translator.js';


export type NotifyMessage = Extract<ServerToAppMessage, { type: 'notify' }>;

export interface INativeNotification {
  onClick(listener: () => void): void;
  onClose(listener: () => void): void;
  show(): void;
}

export type NotificationsDependencies = {
  /** False where the system cannot show notifications. */
  isSupported(): boolean;
  create(title: string, body: string): INativeNotification;
  /** Whether the window is in front of the person on that conversation. */
  isShowingConversation(conversationId: string): boolean;
  /** Shows the window on `path` of the web app. */
  open(path: string): void;
  /** Writes a line to the desktop log. */
  log(text: string): void;
  translate: Translate;
};

/** The text of a notification in the language in use; a kind the app does not know shows the message's own English text. */
function textOf(message: NotifyMessage, t: Translate): { title: string; body: string } {
  switch (message.kind) {
    case 'question':
      return { title: t('notifications.question.title'), body: t('notifications.question.body') };
    case 'turn':
      return { title: t('notifications.turn.title'), body: t('notifications.turn.body') };
    case 'setup':
      return { title: t('notifications.setup.title'), body: t('notifications.setup.body') };
    case 'login':
      return { title: t('notifications.login.title'), body: t('notifications.login.body') };
    case 'quota':
      return { title: t('notifications.quota.title'), body: t('notifications.quota.body') };
    case 'failed':
      return { title: t('notifications.failed.title'), body: t('notifications.failed.body') };
    default:
      return { title: message.title, body: message.body };
  }
}

/** Shows the server's `notify` messages as system notifications; a click opens the conversation. */
export class Notifications {
  // Electron closes a notification its owner no longer references, so the open ones stay here.
  private readonly active = new Set<INativeNotification>();

  constructor(private readonly deps: NotificationsDependencies) {}

  notify(message: NotifyMessage): void {
    const { deps } = this;
    deps.log('Notification requested by the server');
    if (!deps.isSupported()) {
      deps.log('Notification skipped: the system cannot show notifications');
      return;
    }
    if (deps.isShowingConversation(message.conversationId)) {
      deps.log('Notification skipped: the window shows that conversation');
      return;
    }
    const { title, body } = textOf(message, deps.translate);
    const notification = deps.create(title, body);
    this.active.add(notification);
    notification.onClose(() => this.active.delete(notification));
    notification.onClick(() => {
      this.active.delete(notification);
      deps.open(`/c/${encodeURIComponent(message.conversationId)}`);
    });
    notification.show();
    deps.log('Notification shown');
  }
}
