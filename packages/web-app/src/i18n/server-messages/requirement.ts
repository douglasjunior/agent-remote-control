import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { REQUIREMENT_MESSAGES } from '@agent-remote-control/protocol/messages/requirement-messages';

import { i18n } from '../i18n.js';


/** The translation of each code of the requirement messages, from the `messages` namespace. */
export const REQUIREMENT_TEXTS: Readonly<Record<keyof typeof REQUIREMENT_MESSAGES, (params: MessageParams) => string>> = {
  'requirement.unavailable': params => i18n.t('requirement.unavailable', { ...params, ns: 'messages' }),
  'requirement.gitWithXcode': params => i18n.t('requirement.gitWithXcode', { ...params, ns: 'messages' }),
  'requirement.gitForWindows': params => i18n.t('requirement.gitForWindows', { ...params, ns: 'messages' }),
  'requirement.gitWithPackageManager': params => i18n.t('requirement.gitWithPackageManager', { ...params, ns: 'messages' }),
  'requirement.nodeDownload': params => i18n.t('requirement.nodeDownload', { ...params, ns: 'messages' }),
  'requirement.nodeNotRunning': params => i18n.t('requirement.nodeNotRunning', { ...params, ns: 'messages' }),
  'requirement.nodeOutdated': params => i18n.t('requirement.nodeOutdated', { ...params, ns: 'messages' }),
  'requirement.pnpmInstall': params => i18n.t('requirement.pnpmInstall', { ...params, ns: 'messages' }),
  'requirement.pnpmStandalone': params => i18n.t('requirement.pnpmStandalone', { ...params, ns: 'messages' }),
  'requirement.pnpmNotRunning': params => i18n.t('requirement.pnpmNotRunning', { ...params, ns: 'messages' }),
  'requirement.pnpmOutdated': params => i18n.t('requirement.pnpmOutdated', { ...params, ns: 'messages' }),
  'requirement.installerStopped': params => i18n.t('requirement.installerStopped', { ...params, ns: 'messages' }),
  'requirement.notOnThisMachine': params => i18n.t('requirement.notOnThisMachine', { ...params, ns: 'messages' }),
};
