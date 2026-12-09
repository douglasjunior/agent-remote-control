import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { PROJECT_MESSAGES } from '@agent-remote-control/protocol/messages/project-messages';

import { i18n } from '../i18n.js';


/** The translation of each code of the project messages, from the `messages` namespace. */
export const PROJECT_TEXTS: Readonly<Record<keyof typeof PROJECT_MESSAGES, (params: MessageParams) => string>> = {
  'project.nameInvalid': params => i18n.t('project.nameInvalid', { ...params, ns: 'messages' }),
  'project.exists': params => i18n.t('project.exists', { ...params, ns: 'messages' }),
  'project.createFailed': params => i18n.t('project.createFailed', { ...params, ns: 'messages' }),
  'project.gitMissing': params => i18n.t('project.gitMissing', { ...params, ns: 'messages' }),
  'skill.notCustom': params => i18n.t('skill.notCustom', { ...params, ns: 'messages' }),
};
