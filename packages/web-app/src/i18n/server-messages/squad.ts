import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { SQUAD_MESSAGES } from '@agent-remote-control/protocol/messages/squad-messages';

import { i18n } from '../i18n.js';


/** The translation of each code of the squad messages, from the `messages` namespace. */
export const SQUAD_TEXTS: Readonly<Record<keyof typeof SQUAD_MESSAGES, (params: MessageParams) => string>> = {
  'squad.unknown': params => i18n.t('squad.unknown', { ...params, ns: 'messages' }),
  'squad.nameMissing': params => i18n.t('squad.nameMissing', { ...params, ns: 'messages' }),
  'squad.profileMissing': params => i18n.t('squad.profileMissing', { ...params, ns: 'messages' }),
  'squad.unknownRole': params => i18n.t('squad.unknownRole', { ...params, ns: 'messages' }),
  'squad.nameTaken': params => i18n.t('squad.nameTaken', { ...params, ns: 'messages' }),
  'squad.roleProblem': params => i18n.t('squad.roleProblem', { ...params, ns: 'messages' }),
  'profile.unknownAgent': params => i18n.t('profile.unknownAgent', { ...params, ns: 'messages' }),
  'profile.unknownModel': params => i18n.t('profile.unknownModel', { ...params, ns: 'messages' }),
  'profile.effortNeedsModel': params => i18n.t('profile.effortNeedsModel', { ...params, ns: 'messages' }),
  'profile.unknownEffort': params => i18n.t('profile.unknownEffort', { ...params, ns: 'messages' }),
};
