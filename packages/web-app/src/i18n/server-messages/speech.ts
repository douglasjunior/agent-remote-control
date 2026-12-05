import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { SPEECH_MESSAGES } from '@agent-remote-control/protocol/messages/speech-messages';

import { i18n } from '../i18n.js';


/** The translation of each code of the speech messages, from the `messages` namespace. */
export const SPEECH_TEXTS: Readonly<Record<keyof typeof SPEECH_MESSAGES, (params: MessageParams) => string>> = {
  'speech.cancelled': params => i18n.t('speech.cancelled', { ...params, ns: 'messages' }),
  'speech.installFailed': params => i18n.t('speech.installFailed', { ...params, ns: 'messages' }),
  'speech.removeFailed': params => i18n.t('speech.removeFailed', { ...params, ns: 'messages' }),
  'speech.notOffered': params => i18n.t('speech.notOffered', { ...params, ns: 'messages' }),
  'speech.modelNotOffered': params => i18n.t('speech.modelNotOffered', { ...params, ns: 'messages' }),
  'speech.downloadRefused': params => i18n.t('speech.downloadRefused', { ...params, ns: 'messages' }),
  'speech.downloadUnreachable': params => i18n.t('speech.downloadUnreachable', { ...params, ns: 'messages' }),
  'speech.downloadInsecure': params => i18n.t('speech.downloadInsecure', { ...params, ns: 'messages' }),
  'speech.noDiskSpace': params => i18n.t('speech.noDiskSpace', { ...params, ns: 'messages' }),
  'speech.toolsIncomplete': params => i18n.t('speech.toolsIncomplete', { ...params, ns: 'messages' }),
  'speech.gpuFilesIncomplete': params => i18n.t('speech.gpuFilesIncomplete', { ...params, ns: 'messages' }),
  'speech.checksumMismatch': params => i18n.t('speech.checksumMismatch', { ...params, ns: 'messages' }),
  'speech.unpackFailed': params => i18n.t('speech.unpackFailed', { ...params, ns: 'messages' }),
  'speech.archiveEscapes': params => i18n.t('speech.archiveEscapes', { ...params, ns: 'messages' }),
  'speech.transcribing': params => i18n.t('speech.transcribing', { ...params, ns: 'messages' }),
  'speech.noGpu': params => i18n.t('speech.noGpu', { ...params, ns: 'messages' }),
  'speech.gpuFailed': params => i18n.t('speech.gpuFailed', { ...params, ns: 'messages' }),
  'speech.warmUpFailed': params => i18n.t('speech.warmUpFailed', { ...params, ns: 'messages' }),
};
