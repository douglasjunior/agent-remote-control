import type { KnownHost } from '../../connection/known-hosts.js';
import { i18n } from '../../i18n/i18n.js';

import type { HostLive } from './use-host-connections.js';


export type HostState = {
  readonly label: string;
  readonly tone: 'good' | 'pending' | 'bad';
  /** What the user can do about it, when there is something. */
  readonly note?: string;
};

/** The labels are read when the state is built, so a screen that shows one re-renders on a language change. */
function signIn(): HostState {
  return { label: i18n.t('hostState.signIn.label', { ns: 'access' }), tone: 'bad', note: i18n.t('hostState.signIn.note', { ns: 'access' }) };
}

/** How a host shows on the home screen, from what its connection last reported. */
export function hostState(host: Pick<KnownHost, 'hasToken'>, live: HostLive | undefined): HostState {
  if (!host.hasToken) {
    return signIn();
  }
  switch (live?.status ?? 'connecting') {
    case 'starting':
      return { label: i18n.t('hostState.starting.label', { ns: 'access' }), tone: 'pending' };
    case 'connecting':
      return { label: i18n.t('hostState.connecting.label', { ns: 'access' }), tone: 'pending' };
    case 'open':
      return live?.transport === 'turn'
        ? { label: i18n.t('hostState.relay.label', { ns: 'access' }), tone: 'good', note: i18n.t('hostState.relay.note', { ns: 'access' }) }
        : { label: i18n.t('hostState.online.label', { ns: 'access' }), tone: 'good' };
    case 'closed':
      return { label: i18n.t('hostState.offline.label', { ns: 'access' }), tone: 'bad', note: i18n.t('hostState.offline.note', { ns: 'access' }) };
    case 'unauthorized':
      return signIn();
    case 'incompatible':
      return { label: i18n.t('hostState.incompatible.label', { ns: 'access' }), tone: 'bad', note: i18n.t('hostState.incompatible.note', { ns: 'access' }) };
    case 'untrusted':
      return { label: i18n.t('hostState.untrusted.label', { ns: 'access' }), tone: 'bad', note: i18n.t('hostState.untrusted.note', { ns: 'access' }) };
  }
}
