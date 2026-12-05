import type { KnownHost } from '../../connection/known-hosts.js';

import type { HostLive } from './use-host-connections.js';


export type HostState = {
  readonly label: string;
  readonly tone: 'good' | 'pending' | 'bad';
  /** What the user can do about it, when there is something. */
  readonly note?: string;
};

const SIGN_IN: HostState = { label: 'Needs sign-in', tone: 'bad', note: 'Open it to enter its access token again.' };

/** How a host shows on the home screen, from what its connection last reported. */
export function hostState(host: Pick<KnownHost, 'hasToken'>, live: HostLive | undefined): HostState {
  if (!host.hasToken) {
    return SIGN_IN;
  }
  switch (live?.status ?? 'connecting') {
    case 'starting':
      return { label: 'Starting…', tone: 'pending' };
    case 'connecting':
      return { label: 'Connecting…', tone: 'pending' };
    case 'open':
      return live?.transport === 'turn'
        ? { label: 'Online, through a relay', tone: 'good', note: 'No direct path exists from here, so a relay carries the messages. They stay encrypted.' }
        : { label: 'Online', tone: 'good' };
    case 'closed':
      return { label: 'Offline', tone: 'bad', note: 'It is not answering. Check that the computer is on and Agent Remote Control is running.' };
    case 'unauthorized':
      return SIGN_IN;
    case 'incompatible':
      return { label: 'Needs an update', tone: 'bad', note: 'It runs a version this page cannot talk to. Update Agent Remote Control on that computer.' };
    case 'untrusted':
      return { label: 'Not trusted', tone: 'bad', note: 'It presented another certificate than the one in your link, so this page refused it. Open its link again.' };
  }
}
