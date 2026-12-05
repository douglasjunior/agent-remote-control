import { ServerToAppMessage } from '@agent-remote-control/protocol/supervisor-message';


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
};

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
    const notification = deps.create(message.title, message.body);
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
