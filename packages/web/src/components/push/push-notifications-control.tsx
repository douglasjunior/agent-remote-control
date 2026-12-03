import { Bell, BellOff } from 'lucide-react';

import { type PushStatus, usePushNotifications } from '../../push/use-push-notifications.js';
import { Button } from '../ui/button.js';


const NOTES: Readonly<Partial<Record<PushStatus, string>>> = {
  unsupported: 'This browser cannot show push notifications. On an iPhone or iPad, add the app to the Home Screen and open it from there.',
  blocked: 'The browser blocks notifications for this site. Allow them in the site settings, then try again.',
  'host-off': 'This host does not send push notifications. Turn on "Push notifications" below.',
};

/**
 * The notifications of this device: a button, since the browser asks for the permission only after a click. The host
 * sends them when an agent asks a question or a turn ends.
 */
export function PushNotificationsControl() {
  const { status, error, enable, disable } = usePushNotifications();
  const on = status === 'on';
  const disabled = status === 'checking' || status === 'busy' || status === 'unsupported' || status === 'host-off';

  return (
    <div
      role="group"
      aria-labelledby="push-notifications-title"
      className="flex flex-col gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <span id="push-notifications-title" className="text-sm font-medium">Notifications on this device</span>
        <p className="text-[13px] leading-snug text-muted-foreground">
          Get a notification when an agent asks you a question or the agents finish, even with this page closed.
        </p>
        {NOTES[status] && <p aria-live="polite" className="text-xs text-muted-foreground">{NOTES[status]}</p>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </div>
      <Button
        variant={on ? 'outline' : 'default'}
        className="sm:w-72 sm:shrink-0"
        disabled={disabled}
        onClick={() => void (on ? disable() : enable())}
      >
        {on ? <BellOff aria-hidden /> : <Bell aria-hidden />}
        {on ? 'Stop notifying this device' : 'Notify me on this device'}
      </Button>
    </div>
  );
}
