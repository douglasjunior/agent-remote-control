import type { RoleProfile } from '@agent-remote-control/protocol/agent-profile';

import { i18n } from '../i18n/i18n.js';

import { effortLabel } from './effort-label.js';


/** What a role runs on, as "agent · model · effort". */
export function profileSummary(profile: RoleProfile): string {
  return profile.agent
    ? [profile.agent.name, profile.model?.name, effortLabel(profile.effort?.id, profile.effort?.name)].filter(Boolean).join(' · ')
    : i18n.t('roleProfile.notConfigured');
}
