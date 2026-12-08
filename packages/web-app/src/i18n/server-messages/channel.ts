import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { CHANNEL_MESSAGES } from '@agent-remote-control/protocol/messages/channel-messages';

import { i18n } from '../i18n.js';


/** The translation of each code of the channel messages, from the `messages` namespace. */
export const CHANNEL_TEXTS: Readonly<Record<keyof typeof CHANNEL_MESSAGES, (params: MessageParams) => string>> = {
  'command.invalid': params => i18n.t('command.invalid', { ...params, ns: 'messages' }),
  'command.failed': params => i18n.t('command.failed', { ...params, ns: 'messages' }),
  'conversation.unknown': params => i18n.t('conversation.unknown', { ...params, ns: 'messages' }),
  'retry.none': params => i18n.t('retry.none', { ...params, ns: 'messages' }),
  'question.alreadyAnswered': params => i18n.t('question.alreadyAnswered', { ...params, ns: 'messages' }),
  'push.disabled': params => i18n.t('push.disabled', { ...params, ns: 'messages' }),
  'upload.idInUse': params => i18n.t('upload.idInUse', { ...params, ns: 'messages' }),
  'upload.tooLarge': params => i18n.t('upload.tooLarge', { ...params, ns: 'messages' }),
  'upload.tooMany': params => i18n.t('upload.tooMany', { ...params, ns: 'messages' }),
  'upload.unknown': params => i18n.t('upload.unknown', { ...params, ns: 'messages' }),
  'upload.timedOut': params => i18n.t('upload.timedOut', { ...params, ns: 'messages' }),
  'upload.outOfOrder': params => i18n.t('upload.outOfOrder', { ...params, ns: 'messages' }),
  'upload.chunkTooLarge': params => i18n.t('upload.chunkTooLarge', { ...params, ns: 'messages' }),
  'upload.incomplete': params => i18n.t('upload.incomplete', { ...params, ns: 'messages' }),
  'upload.failed': params => i18n.t('upload.failed', { ...params, ns: 'messages' }),
  'discord.noToken': params => i18n.t('discord.noToken', { ...params, ns: 'messages' }),
  'discord.tokenRefused': params => i18n.t('discord.tokenRefused', { ...params, ns: 'messages' }),
  'discord.notInServer': params => i18n.t('discord.notInServer', { ...params, ns: 'messages' }),
  'discord.unreachable': params => i18n.t('discord.unreachable', { ...params, ns: 'messages' }),
  'notice.notConfigured': params => i18n.t('notice.notConfigured', { ...params, ns: 'messages' }),
  'notice.tooManyAttachments': params => i18n.t('notice.tooManyAttachments', { ...params, ns: 'messages' }),
  'notice.conversationGone': params => i18n.t('notice.conversationGone', { ...params, ns: 'messages' }),
  'notice.attachmentMissingMessage': params => i18n.t('notice.attachmentMissingMessage', { ...params, ns: 'messages' }),
  'notice.attachmentMissingAnswer': params => i18n.t('notice.attachmentMissingAnswer', { ...params, ns: 'messages' }),
  'notice.requestFailed': params => i18n.t('notice.requestFailed', { ...params, ns: 'messages' }),
  'notice.resumeFailed': params => i18n.t('notice.resumeFailed', { ...params, ns: 'messages' }),
  'notice.nothingToCancel': params => i18n.t('notice.nothingToCancel', { ...params, ns: 'messages' }),
  'notice.questionClosed': params => i18n.t('notice.questionClosed', { ...params, ns: 'messages' }),
  'notice.answersSent': params => i18n.t('notice.answersSent', { ...params, ns: 'messages' }),
  'notice.answersSentProject': params => i18n.t('notice.answersSentProject', { ...params, ns: 'messages' }),
  'notice.invalidOption': params => i18n.t('notice.invalidOption', { ...params, ns: 'messages' }),
  'notice.noReply': params => i18n.t('notice.noReply', { ...params, ns: 'messages' }),
  'notice.noReplyDecides': params => i18n.t('notice.noReplyDecides', { ...params, ns: 'messages' }),
  'notice.noReplyAssumedOne': params => i18n.t('notice.noReplyAssumedOne', { ...params, ns: 'messages' }),
  'notice.noReplyAssumedAll': params => i18n.t('notice.noReplyAssumedAll', { ...params, ns: 'messages' }),
  'notice.noReplyAssumedSome': params => i18n.t('notice.noReplyAssumedSome', { ...params, ns: 'messages' }),
  'notice.speechNotReady': params => i18n.t('notice.speechNotReady', { ...params, ns: 'messages' }),
  'notice.noSpeechHeard': params => i18n.t('notice.noSpeechHeard', { ...params, ns: 'messages' }),
  'notice.transcriptionFailed': params => i18n.t('notice.transcriptionFailed', { ...params, ns: 'messages' }),
};
