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
  'preview.startFailed': params => i18n.t('preview.startFailed', { ...params, ns: 'messages' }),
  'preview.proxyFailed': params => i18n.t('preview.proxyFailed', { ...params, ns: 'messages' }),
  'preview.unknownService': params => i18n.t('preview.unknownService', { ...params, ns: 'messages' }),
  'preview.setupTimedOut': params => i18n.t('preview.setupTimedOut', { ...params, ns: 'messages' }),
  'preview.setupStopped': params => i18n.t('preview.setupStopped', { ...params, ns: 'messages' }),
  'preview.setupStoppedWithCode': params => i18n.t('preview.setupStoppedWithCode', { ...params, ns: 'messages' }),
  'preview.serviceStopped': params => i18n.t('preview.serviceStopped', { ...params, ns: 'messages' }),
  'preview.serviceStoppedWithCode': params => i18n.t('preview.serviceStoppedWithCode', { ...params, ns: 'messages' }),
  'preview.serviceStoppedEarly': params => i18n.t('preview.serviceStoppedEarly', { ...params, ns: 'messages' }),
  'preview.serviceStoppedEarlyWithCode': params => i18n.t('preview.serviceStoppedEarlyWithCode', { ...params, ns: 'messages' }),
  'preview.serviceSilent': params => i18n.t('preview.serviceSilent', { ...params, ns: 'messages' }),
  'preview.dependencyFailed': params => i18n.t('preview.dependencyFailed', { ...params, ns: 'messages' }),
  'preview.cleanupTimedOut': params => i18n.t('preview.cleanupTimedOut', { ...params, ns: 'messages' }),
  'preview.cleanupStopped': params => i18n.t('preview.cleanupStopped', { ...params, ns: 'messages' }),
  'preview.cleanupStoppedWithCode': params => i18n.t('preview.cleanupStoppedWithCode', { ...params, ns: 'messages' }),
  'preview.prepareTimedOut': params => i18n.t('preview.prepareTimedOut', { ...params, ns: 'messages' }),
  'preview.prepareStopped': params => i18n.t('preview.prepareStopped', { ...params, ns: 'messages' }),
  'preview.prepareStoppedWithCode': params => i18n.t('preview.prepareStoppedWithCode', { ...params, ns: 'messages' }),
  'preview.buildTimedOut': params => i18n.t('preview.buildTimedOut', { ...params, ns: 'messages' }),
  'preview.buildStopped': params => i18n.t('preview.buildStopped', { ...params, ns: 'messages' }),
  'preview.buildStoppedWithCode': params => i18n.t('preview.buildStoppedWithCode', { ...params, ns: 'messages' }),
  'preview.noBuildCommand': params => i18n.t('preview.noBuildCommand', { ...params, ns: 'messages' }),
  'preview.buildWroteNoIndex': params => i18n.t('preview.buildWroteNoIndex', { ...params, ns: 'messages' }),
  'preview.unknownOutput': params => i18n.t('preview.unknownOutput', { ...params, ns: 'messages' }),
  'preview.tooManyWatches': params => i18n.t('preview.tooManyWatches', { ...params, ns: 'messages' }),
};
