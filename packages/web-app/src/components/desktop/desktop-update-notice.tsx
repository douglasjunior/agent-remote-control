import type { DesktopUpdateAction, DesktopUpdateState } from '@agent-remote-control/protocol/desktop-api';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useHost } from '../../host/host-context.js';
import { Button } from '../ui/button.js';


/**
 * In the desktop app, the offer of a newer version; nothing elsewhere or while there is no update. The app asks the
 * person to confirm a restart that ends turns in progress.
 */
export function DesktopUpdateNotice() {
  const { t } = useTranslation('access');
  const { updates } = useHost();
  const [state, setState] = useState<DesktopUpdateState>(() => updates?.updateState() ?? { kind: 'none' });

  useEffect(() => updates?.onUpdateState(setState), [updates]);

  if (!updates || state.kind !== 'ready') {
    return null;
  }
  const labels: Record<DesktopUpdateAction, string> = {
    restart: t('updateNotice.restart', { version: state.version }),
    move: t('updateNotice.move'),
    store: t('updateNotice.store', { version: state.version }),
  };
  return (
    <Button size="sm" variant="outline" className="shrink-0" onClick={() => updates.installUpdate()}>
      <Download />
      <span className="hidden sm:inline">{labels[state.action]}</span>
      <span className="sm:hidden">{t('updateNotice.short')}</span>
    </Button>
  );
}
