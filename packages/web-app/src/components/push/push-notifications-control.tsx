import { Bell, BellOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { type PushStatus, usePushNotifications } from '../../push/use-push-notifications.js';
import { Button } from '../ui/button.js';


/**
 * The notifications of this device: a button, since the browser asks for the permission only after a click. The host
 * sends them when an agent asks a question or a turn ends.
 */
export function PushNotificationsControl() {
  const { t } = useTranslation('preview');
  const { status, error, enable, disable } = usePushNotifications();
  const notes: Readonly<Partial<Record<PushStatus, string>>> = {
    unsupported: t('push.unsupported'),
    blocked: t('push.blocked'),
    'host-off': t('push.hostOff'),
  };
  const on = status === 'on';
  const disabled = status === 'checking' || status === 'busy' || status === 'unsupported' || status === 'host-off';

  return (
    <div
      role="group"
      aria-labelledby="push-notifications-title"
      className="flex flex-col gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <span id="push-notifications-title" className="text-sm font-medium">{t('push.title')}</span>
        <p className="text-[13px] leading-snug text-muted-foreground">
          {t('push.description')}
        </p>
        {notes[status] && <p aria-live="polite" className="text-xs text-muted-foreground">{notes[status]}</p>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </div>
      <Button
        variant={on ? 'outline' : 'default'}
        className="sm:w-72 sm:shrink-0"
        disabled={disabled}
        onClick={() => void (on ? disable() : enable())}
      >
        {on ? <BellOff aria-hidden /> : <Bell aria-hidden />}
        {on ? t('push.disable') : t('push.enable')}
      </Button>
    </div>
  );
}
