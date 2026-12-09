import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import { describeIssue } from '@agent-remote-control/protocol/schema-message';
import type { MessageCode } from '@agent-remote-control/protocol/server-message';

import { AGENT_TEXTS } from './server-messages/agent.js';
import { ARTIFACT_TEXTS } from './server-messages/artifact.js';
import { CHANNEL_TEXTS } from './server-messages/channel.js';
import { PREVIEW_TEXTS } from './server-messages/preview.js';
import { PROJECT_TEXTS } from './server-messages/project.js';
import { REQUIREMENT_TEXTS } from './server-messages/requirement.js';
import { SETTINGS_TEXTS } from './server-messages/settings.js';
import { SPEECH_TEXTS } from './server-messages/speech.js';
import { SQUAD_TEXTS } from './server-messages/squad.js';
import { fieldsWord, fieldWord, statusWord, typesWord, typeWord } from './server-messages/words.js';


const TEXTS: Readonly<Record<MessageCode, (params: MessageParams) => string>> = {
  ...AGENT_TEXTS,
  ...REQUIREMENT_TEXTS,
  ...ARTIFACT_TEXTS,
  ...CHANNEL_TEXTS,
  ...PREVIEW_TEXTS,
  ...PROJECT_TEXTS,
  ...SETTINGS_TEXTS,
  ...SPEECH_TEXTS,
  ...SQUAD_TEXTS,
};

const text = (value: string | number | undefined): string => String(value ?? '');

/** The parameters that name a board word by its id are put in the language of the interface before the text is filled in. */
const WORDS: Readonly<Partial<Record<MessageCode, (params: MessageParams) => MessageParams>>> = {
  'artifact.parentNotAllowed': params => ({ ...params, type: typeWord(text(params.type)) }),
  'artifact.parentWrongType': params => ({ ...params, type: typeWord(text(params.type)), allowed: typesWord(text(params.allowed)), parentType: typeWord(text(params.parentType)) }),
  'artifact.leaveFeatureStatus': params => ({ ...params, status: statusWord(text(params.status)) }),
  'artifact.claimHeld': params => ({ ...params, field: fieldWord(text(params.field)) }),
  'artifact.history.created': params => ({ ...params, type: typeWord(text(params.type)) }),
  'artifact.history.statusChanged': params => ({ ...params, from: statusWord(text(params.from)), to: statusWord(text(params.to)) }),
  'artifact.history.statusChangedAnd': params => ({ ...params, from: statusWord(text(params.from)), to: statusWord(text(params.to)), fields: fieldsWord(text(params.fields)) }),
  'artifact.history.updated': params => ({ ...params, fields: fieldsWord(text(params.fields)) }),
};

/** What a failed schema check says in the language of the interface. */
export function issueText(message: string): string {
  const { text, code, params } = describeIssue(message);
  return serverText(text, { code, params });
}

function isKnown(code: string): code is MessageCode {
  return Object.hasOwn(TEXTS, code);
}

/**
 * What a server message says in the language of the interface: its code translated with its parameters, or the English
 * text the server wrote when the message has no code or the code is one this app does not know. A parameter `detail` that
 * the server gives a `detailCode` is that other message, translated in place.
 */
export function serverText(english: string, coded: { readonly code?: string; readonly params?: MessageParams } = {}): string {
  const { code, params = {} } = coded;
  if (code === undefined || !isKnown(code)) {
    return english;
  }
  const { detailCode, ...rest } = params;
  const detail = typeof detailCode === 'string' && isKnown(detailCode) ? serverText(text(rest.detail), { code: detailCode, params: rest }) : rest.detail;
  const filled = detail === undefined ? rest : { ...rest, detail };
  return TEXTS[code](WORDS[code]?.(filled) ?? filled);
}
