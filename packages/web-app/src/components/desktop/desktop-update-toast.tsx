import type { DesktopUpdateAction, DesktopUpdateState } from '@agent-remote-control/protocol/desktop-api';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useHost } from '../../host/host-context.js';


const TOAST_ID = 'desktop-update';

/**
 * In the desktop app, the offer of a newer version as a toast that stays until the app starts installing it or the
 * person closes it; a closed offer comes back only for a newer version. The app asks the person to confirm a restart
 * that ends turns in progress.
 */
export function DesktopUpdateToast() {
  const { t } = useTranslation('access');
  const { updates } = useHost();
  const closedVersion = useRef<string | null>(null);

  useEffect(() => {
    if (!updates) {
      return;
    }
    const show = (state: DesktopUpdateState) => {
      if (state.kind !== 'ready') {
        toast.dismiss(TOAST_ID);
        return;
      }
      if (state.version === closedVersion.current) {
        return;
      }
      const texts: Record<DesktopUpdateAction, { description: string; action: string }> = {
        restart: { description: t('updateNotice.restart.description'), action: t('updateNotice.restart.action') },
        move: { description: t('updateNotice.move.description'), action: t('updateNotice.move.action') },
        store: { description: t('updateNotice.store.description'), action: t('updateNotice.store.action') },
      };
      const { description, action } = texts[state.action];
      toast(t('updateNotice.title', { version: state.version }), {
        id: TOAST_ID,
        duration: Infinity,
        closeButton: true,
        description,
        action: {
          label: action,
          // The app may still ask to confirm, and the offer stays until the update goes or the person closes it.
          onClick: (event) => {
            event.preventDefault();
            updates.installUpdate();
          },
        },
        onDismiss: () => {
          closedVersion.current = state.version;
        },
      });
    };
    show(updates.updateState());
    const unsubscribe = updates.onUpdateState(show);
    return () => {
      unsubscribe();
      toast.dismiss(TOAST_ID);
    };
  }, [updates, t]);

  return null;
}
