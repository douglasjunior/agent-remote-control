import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { SETTINGS_MESSAGES } from '@agent-remote-control/protocol/messages/settings-messages';

import { i18n } from '../i18n.js';


/** The translation of each code of the settings messages, from the `messages` namespace. */
export const SETTINGS_TEXTS: Readonly<Record<keyof typeof SETTINGS_MESSAGES, (params: MessageParams) => string>> = {
  'settings.unknown': params => i18n.t('settings.unknown', { ...params, ns: 'messages' }),
  'settings.envOnly': params => i18n.t('settings.envOnly', { ...params, ns: 'messages' }),
  'settings.appManaged': params => i18n.t('settings.appManaged', { ...params, ns: 'messages' }),
  'settings.changeAndReset': params => i18n.t('settings.changeAndReset', { ...params, ns: 'messages' }),
  'settings.invalid': params => i18n.t('settings.invalid', { ...params, ns: 'messages' }),
  'settings.noWayIn': params => i18n.t('settings.noWayIn', { ...params, ns: 'messages' }),
  'settings.hostLoopback': params => i18n.t('settings.hostLoopback', { ...params, ns: 'messages' }),
  'settings.keepOrigin': params => i18n.t('settings.keepOrigin', { ...params, ns: 'messages' }),
  'settings.keepRemote': params => i18n.t('settings.keepRemote', { ...params, ns: 'messages' }),
  'settings.portInUse': params => i18n.t('settings.portInUse', { ...params, ns: 'messages' }),
  'settings.workspaceFolder': params => i18n.t('settings.workspaceFolder', { ...params, ns: 'messages' }),
  'settings.cannotRestart': params => i18n.t('settings.cannotRestart', { ...params, ns: 'messages' }),
  'settings.folder.relative': params => i18n.t('settings.folder.relative', { ...params, ns: 'messages' }),
  'settings.folder.system': params => i18n.t('settings.folder.system', { ...params, ns: 'messages' }),
  'settings.folder.app': params => i18n.t('settings.folder.app', { ...params, ns: 'messages' }),
  'settings.folder.notWritable': params => i18n.t('settings.folder.notWritable', { ...params, ns: 'messages' }),
  'settings.schema.wholeNumber': params => i18n.t('settings.schema.wholeNumber', { ...params, ns: 'messages' }),
  'settings.schema.aboveZero': params => i18n.t('settings.schema.aboveZero', { ...params, ns: 'messages' }),
  'settings.schema.zeroOrMore': params => i18n.t('settings.schema.zeroOrMore', { ...params, ns: 'messages' }),
  'settings.schema.atMost': params => i18n.t('settings.schema.atMost', { ...params, ns: 'messages' }),
  'settings.schema.atMostDays': params => i18n.t('settings.schema.atMostDays', { ...params, ns: 'messages' }),
  'settings.schema.shorterValue': params => i18n.t('settings.schema.shorterValue', { ...params, ns: 'messages' }),
  'settings.schema.fullFolderPath': params => i18n.t('settings.schema.fullFolderPath', { ...params, ns: 'messages' }),
  'settings.schema.origins': params => i18n.t('settings.schema.origins', { ...params, ns: 'messages' }),
  'settings.schema.port': params => i18n.t('settings.schema.port', { ...params, ns: 'messages' }),
  'settings.schema.accessToken': params => i18n.t('settings.schema.accessToken', { ...params, ns: 'messages' }),
  'settings.schema.botToken': params => i18n.t('settings.schema.botToken', { ...params, ns: 'messages' }),
  'settings.schema.guildId': params => i18n.t('settings.schema.guildId', { ...params, ns: 'messages' }),
  'settings.schema.signalingUrl': params => i18n.t('settings.schema.signalingUrl', { ...params, ns: 'messages' }),
  'settings.schema.modelName': params => i18n.t('settings.schema.modelName', { ...params, ns: 'messages' }),
  'settings.schema.speechLanguage': params => i18n.t('settings.schema.speechLanguage', { ...params, ns: 'messages' }),
  'settings.schema.credentialStore': params => i18n.t('settings.schema.credentialStore', { ...params, ns: 'messages' }),
  'settings.schema.jsonObject': params => i18n.t('settings.schema.jsonObject', { ...params, ns: 'messages' }),
  'settings.schema.httpUrl': params => i18n.t('settings.schema.httpUrl', { ...params, ns: 'messages' }),
  'settings.schema.languageName': params => i18n.t('settings.schema.languageName', { ...params, ns: 'messages' }),
  'settings.schema.languageShorter': params => i18n.t('settings.schema.languageShorter', { ...params, ns: 'messages' }),
  'settings.schema.languageCharacters': params => i18n.t('settings.schema.languageCharacters', { ...params, ns: 'messages' }),
};
