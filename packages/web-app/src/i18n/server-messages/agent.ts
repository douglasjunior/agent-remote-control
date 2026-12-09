import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { AGENT_MESSAGES } from '@agent-remote-control/protocol/messages/agent-messages';

import { i18n } from '../i18n.js';


/** The translation of each code of the agent messages, from the `messages` namespace. */
export const AGENT_TEXTS: Readonly<Record<keyof typeof AGENT_MESSAGES, (params: MessageParams) => string>> = {
  'agent.cliMissing': params => i18n.t('agent.cliMissing', { ...params, ns: 'messages' }),
  'agent.authRequired': params => i18n.t('agent.authRequired', { ...params, ns: 'messages' }),
  'agent.binaryNotFound': params => i18n.t('agent.binaryNotFound', { ...params, ns: 'messages' }),
  'agent.noInterruptedWork': params => i18n.t('agent.noInterruptedWork', { ...params, ns: 'messages' }),
  'agentAuth.disabled': params => i18n.t('agentAuth.disabled', { ...params, ns: 'messages' }),
  'agentAuth.noLogin': params => i18n.t('agentAuth.noLogin', { ...params, ns: 'messages' }),
  'agentAuth.cliNotFound': params => i18n.t('agentAuth.cliNotFound', { ...params, ns: 'messages' }),
  'agentAuth.startFailed': params => i18n.t('agentAuth.startFailed', { ...params, ns: 'messages' }),
  'agentAuth.loginNotStarted': params => i18n.t('agentAuth.loginNotStarted', { ...params, ns: 'messages' }),
  'agentAuth.cliNotStarted': params => i18n.t('agentAuth.cliNotStarted', { ...params, ns: 'messages' }),
  'agentAuth.noCodeWaiting': params => i18n.t('agentAuth.noCodeWaiting', { ...params, ns: 'messages' }),
  'agentAuth.timedOut': params => i18n.t('agentAuth.timedOut', { ...params, ns: 'messages' }),
  'agentAuth.exited': params => i18n.t('agentAuth.exited', { ...params, ns: 'messages' }),
  'agentAuth.stillLoggedOut': params => i18n.t('agentAuth.stillLoggedOut', { ...params, ns: 'messages' }),
  'requirement.unavailable': params => i18n.t('requirement.unavailable', { ...params, ns: 'messages' }),
  'requirement.gitWithXcode': params => i18n.t('requirement.gitWithXcode', { ...params, ns: 'messages' }),
  'requirement.gitForWindows': params => i18n.t('requirement.gitForWindows', { ...params, ns: 'messages' }),
  'requirement.gitWithPackageManager': params => i18n.t('requirement.gitWithPackageManager', { ...params, ns: 'messages' }),
  'requirement.nodeDownload': params => i18n.t('requirement.nodeDownload', { ...params, ns: 'messages' }),
  'requirement.nodeNotRunning': params => i18n.t('requirement.nodeNotRunning', { ...params, ns: 'messages' }),
  'requirement.nodeOutdated': params => i18n.t('requirement.nodeOutdated', { ...params, ns: 'messages' }),
  'requirement.pnpmInstall': params => i18n.t('requirement.pnpmInstall', { ...params, ns: 'messages' }),
  'requirement.installerStopped': params => i18n.t('requirement.installerStopped', { ...params, ns: 'messages' }),
  'requirement.notOnThisMachine': params => i18n.t('requirement.notOnThisMachine', { ...params, ns: 'messages' }),
};
