import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { PREVIEW_MESSAGES } from '@agent-remote-control/protocol/messages/preview-messages';

import { i18n } from '../i18n.js';


/** The translation of each code of the preview messages, from the `messages` namespace. */
export const PREVIEW_TEXTS: Readonly<Record<keyof typeof PREVIEW_MESSAGES, (params: MessageParams) => string>> = {
  'preview.closing': params => i18n.t('preview.closing', { ...params, ns: 'messages' }),
  'preview.releasing': params => i18n.t('preview.releasing', { ...params, ns: 'messages' }),
  'preview.notConfigured': params => i18n.t('preview.notConfigured', { ...params, ns: 'messages' }),
  'preview.unknownProject': params => i18n.t('preview.unknownProject', { ...params, ns: 'messages' }),
  'preview.unknownTask': params => i18n.t('preview.unknownTask', { ...params, ns: 'messages' }),
  'preview.unknownTaskOfProject': params => i18n.t('preview.unknownTaskOfProject', { ...params, ns: 'messages' }),
  'preview.taskWithoutFolder': params => i18n.t('preview.taskWithoutFolder', { ...params, ns: 'messages' }),
  'preview.notRunning': params => i18n.t('preview.notRunning', { ...params, ns: 'messages' }),
  'preview.crossSiteUnreachable': params => i18n.t('preview.crossSiteUnreachable', { ...params, ns: 'messages' }),
  'preview.startFailed': params => i18n.t('preview.startFailed', { ...params, ns: 'messages' }),
  'preview.restartFailed': params => i18n.t('preview.restartFailed', { ...params, ns: 'messages' }),
  'preview.proxyFailed': params => i18n.t('preview.proxyFailed', { ...params, ns: 'messages' }),
  'preview.setupTimedOut': params => i18n.t('preview.setupTimedOut', { ...params, ns: 'messages' }),
  'preview.setupStopped': params => i18n.t('preview.setupStopped', { ...params, ns: 'messages' }),
  'preview.setupStoppedWithCode': params => i18n.t('preview.setupStoppedWithCode', { ...params, ns: 'messages' }),
  'preview.devServerStopped': params => i18n.t('preview.devServerStopped', { ...params, ns: 'messages' }),
  'preview.devServerStoppedWithCode': params => i18n.t('preview.devServerStoppedWithCode', { ...params, ns: 'messages' }),
  'preview.devServerStoppedEarly': params => i18n.t('preview.devServerStoppedEarly', { ...params, ns: 'messages' }),
  'preview.devServerStoppedEarlyWithCode': params => i18n.t('preview.devServerStoppedEarlyWithCode', { ...params, ns: 'messages' }),
  'preview.devServerSilent': params => i18n.t('preview.devServerSilent', { ...params, ns: 'messages' }),
  'preview.buildTimedOut': params => i18n.t('preview.buildTimedOut', { ...params, ns: 'messages' }),
  'preview.buildStopped': params => i18n.t('preview.buildStopped', { ...params, ns: 'messages' }),
  'preview.buildStoppedWithCode': params => i18n.t('preview.buildStoppedWithCode', { ...params, ns: 'messages' }),
  'preview.buildWroteNoIndex': params => i18n.t('preview.buildWroteNoIndex', { ...params, ns: 'messages' }),
};
