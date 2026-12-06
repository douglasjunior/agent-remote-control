import type { SettingsRestart, SettingView } from '@agent-remote-control/protocol/settings';
import { useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';


const NO_RESTART: SettingsRestart = { pending: [], available: false };

type SettingViews = {
  /** `null` until the first `settings`. */
  readonly views: readonly SettingView[] | null;
  readonly restart: SettingsRestart;
};

/** The settings of the server as it last reported them: asked for once connected, and updated whenever any client changes them. */
export function useSettingViews(): SettingViews {
  const { connection, status } = useConnection();
  const [state, setState] = useState<SettingViews>({ views: null, restart: NO_RESTART });

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'settings') {
      setState({ views: event.settings, restart: event.restart ?? NO_RESTART });
    }
  }), [connection]);

  useEffect(() => {
    if (status === 'open') {
      connection.send({ type: 'settings.get' });
    }
  }, [connection, status]);

  return state;
}

/** One setting as the server reports it: undefined until the first answer. */
export function useSettingView(key: string): SettingView | undefined {
  return useSettingViews().views?.find(view => view.key === key);
}
