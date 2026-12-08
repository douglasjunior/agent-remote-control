import type { DesktopUpdateState } from '@agent-remote-control/protocol/desktop-api';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useHost } from '../../host/host-context.js';
import { Button } from '../ui/button.js';


/**
 * In the desktop app, the offer to install the update it downloaded; nothing elsewhere or while there is no update. The
 * app asks the person to confirm the restart, which ends the turns in progress.
 */
export function DesktopUpdateNotice() {
  const { t } = useTranslation('access');
  const { updates } = useHost();
  const [state, setState] = useState<DesktopUpdateState>(() => updates?.updateState() ?? { kind: 'none' });

  useEffect(() => updates?.onUpdateState(setState), [updates]);

  if (!updates || state.kind !== 'ready') {
    return null;
  }
  return (
    <Button size="sm" variant="outline" className="shrink-0" onClick={() => updates.restartToUpdate()}>
      <Download />
      <span className="hidden sm:inline">
        {state.action === 'move' ? t('updateNotice.move') : t('updateNotice.restart', { version: state.version })}
      </span>
      <span className="sm:hidden">{t('updateNotice.short')}</span>
    </Button>
  );
}
