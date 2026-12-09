import type { IArcDesktopApi } from '@agent-remote-control/protocol/desktop-api';

import type { IMicrophoneAccess, MicrophoneBlocked, MicrophonePlace } from './app-host.js';


const PLACES: Readonly<Record<string, MicrophonePlace>> = { darwin: 'macos', win32: 'windows' };

/**
 * The microphone of the desktop app: the system's permission for the app, which the main process reads. Only a refusal
 * blocks; macOS asks the person itself while nothing is decided, and Linux has no such permission. The privacy settings
 * of macOS and Windows open from the page.
 */
export function desktopMicrophone(api: Pick<IArcDesktopApi, 'platform' | 'microphone' | 'openMicrophoneSettings'>): IMicrophoneAccess {
  const place = PLACES[api.platform()] ?? 'system';
  const blocked: MicrophoneBlocked = {
    state: 'blocked',
    place,
    ...(place !== 'system' && { openSettings: () => api.openMicrophoneSettings() }),
  };
  return {
    permission: async () => ((await api.microphone()) === 'denied' ? blocked : { state: 'ready' }),
    refusal: blocked,
  };
}
