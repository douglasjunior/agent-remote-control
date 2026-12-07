import type { SettingKey } from '@agent-remote-control/protocol/settings';


/**
 * The settings the remote link and the signaling registration are built from; a change to any of them restarts remote
 * access. `WEB_ACCESS_TOKEN` is not among them: it applies when the whole server restarts.
 */
export const REMOTE_ACCESS_SETTING_KEYS: readonly SettingKey[] = ['REMOTE_ENABLED', 'REMOTE_URL'];
