import type { DesktopUpdateState } from '@agent-remote-control/protocol/desktop-api';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';

import { desktopApi } from '../../lib/desktop-app.js';
import { Button } from '../ui/button.js';


/** In the desktop app, the offer to install the update it downloaded; nothing elsewhere or while there is no update. */
export function DesktopUpdateNotice() {
  const api = desktopApi();
  const [state, setState] = useState<DesktopUpdateState>(() => api?.updateState() ?? { kind: 'none' });

  useEffect(() => api?.onUpdateState(setState), [api]);

  if (!api || state.kind !== 'ready') {
    return null;
  }
  return (
    <Button size="sm" variant="outline" className="shrink-0" onClick={() => api.restartToUpdate()}>
      <Download />
      <span className="hidden sm:inline">
        {state.action === 'move' ? 'Move to Applications to update' : `Restart to update (${state.version})`}
      </span>
      <span className="sm:hidden">Update</span>
    </Button>
  );
}
