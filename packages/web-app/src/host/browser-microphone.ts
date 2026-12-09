import type { IMicrophoneAccess, MicrophoneBlocked } from './app-host.js';


const BLOCKED_IN_BROWSER: MicrophoneBlocked = { state: 'blocked', place: 'browser' };

/**
 * The microphone of a browser page: the browser's permission for the page, which the Permissions API reads without
 * asking. A browser without that API, or that does not know the `microphone` name, asks when the recording starts. A
 * page the browser allows can still be refused by the system's permission for the browser, which no API reads, so a
 * refusal points at both.
 */
export const browserMicrophone: IMicrophoneAccess = {
  permission: async () => {
    try {
      const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      return status.state === 'denied' ? BLOCKED_IN_BROWSER : { state: 'ready', refusal: BLOCKED_IN_BROWSER };
    } catch {
      return { state: 'ready', refusal: BLOCKED_IN_BROWSER };
    }
  },
};
