import type { SettingsRestart, SettingView } from '@agent-remote-control/protocol/settings';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';


const NO_RESTART: SettingsRestart = { pending: [], available: false };

type SettingViews = {
  /** `null` until the first `settings`. */
  readonly views: readonly SettingView[] | null;
  readonly restart: SettingsRestart;
};

const SettingViewsContext = createContext<SettingViews | null>(null);

/**
 * The settings of the server as it last reported them, one copy per connection: asked for once connected, and updated
 * whenever any client changes them. Every component that reads a setting reads this copy.
 */
export function SettingsViewsProvider({ children }: { readonly children: ReactNode }) {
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

  const value = useMemo(() => state, [state]);
  return <SettingViewsContext.Provider value={value}>{children}</SettingViewsContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSettingViews(): SettingViews {
  const value = useContext(SettingViewsContext);
  if (!value) {
    throw new Error('useSettingViews must be used inside SettingsViewsProvider');
  }
  return value;
}

/** One setting as the server reports it: undefined until the first answer. */
// eslint-disable-next-line react-refresh/only-export-components
export function useSettingView(key: string): SettingView | undefined {
  return useSettingViews().views?.find(view => view.key === key);
}
