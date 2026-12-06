import type { SettingView } from '@agent-remote-control/protocol/settings';


/** The two settings of remote access as the server reports them. */
export function remoteSettingViews(enabled: boolean, url: string): SettingView[] {
  const base = { group: 'remote', apply: 'live', envOnly: false, source: 'default' } as const;
  return [
    { ...base, key: 'REMOTE_ENABLED', kind: 'boolean', value: enabled, defaultValue: false },
    { ...base, key: 'REMOTE_URL', kind: 'text', value: url, defaultValue: '' },
  ];
}
