import { codedText, type CodedFields, type CodedText, type MessageArguments, type MessageParams } from './message-text.js';
import { AGENT_MESSAGES } from './messages/agent-messages.js';
import { ARTIFACT_MESSAGES } from './messages/artifact-messages.js';
import { CHANNEL_MESSAGES } from './messages/channel-messages.js';
import { PREVIEW_MESSAGES } from './messages/preview-messages.js';
import { PROJECT_MESSAGES } from './messages/project-messages.js';
import { REQUIREMENT_MESSAGES } from './messages/requirement-messages.js';
import { SETTINGS_MESSAGES } from './messages/settings-messages.js';
import { SPEECH_MESSAGES } from './messages/speech-messages.js';
import { SQUAD_MESSAGES } from './messages/squad-messages.js';


/**
 * Every prose the server writes for the person to read, by code, in English. The server sends the code and its
 * parameters next to the English text, and the web app shows its own translation of the code.
 */
export const SERVER_MESSAGES = {
  ...AGENT_MESSAGES,
  ...ARTIFACT_MESSAGES,
  ...CHANNEL_MESSAGES,
  ...PREVIEW_MESSAGES,
  ...PROJECT_MESSAGES,
  ...REQUIREMENT_MESSAGES,
  ...SETTINGS_MESSAGES,
  ...SPEECH_MESSAGES,
  ...SQUAD_MESSAGES,
} as const;

export type MessageCode = keyof typeof SERVER_MESSAGES;

/** The English text of a message with the code and parameters the web app translates it from. */
export function messageOf<Code extends MessageCode>(code: Code, ...args: MessageArguments<typeof SERVER_MESSAGES, Code>): CodedText<Code> {
  return codedText(SERVER_MESSAGES, code, ...args);
}

/** The fields of a result that failed: `error` in English, then the `code` and `params` to translate it from. */
export type Failure = { readonly error: string } & CodedFields<MessageCode>;

/** A result that did not go ahead, saying why. */
export type Refused = { readonly ok: false } & Failure;

export function failureOf<Code extends MessageCode>(code: Code, ...args: MessageArguments<typeof SERVER_MESSAGES, Code>): { readonly error: string; readonly code: Code; readonly params?: MessageParams } {
  const { text, ...coded } = messageOf(code, ...args);
  return { error: text, ...coded };
}

/** Like `failureOf` for a result that names its text `reason`. */
export function reasonOf<Code extends MessageCode>(code: Code, ...args: MessageArguments<typeof SERVER_MESSAGES, Code>): { readonly reason: string; readonly code: Code; readonly params?: MessageParams } {
  const { text, ...coded } = messageOf(code, ...args);
  return { reason: text, ...coded };
}

/** Like `failureOf` for a requirement that names its text `hint`. */
export function hintOf<Code extends MessageCode>(code: Code, ...args: MessageArguments<typeof SERVER_MESSAGES, Code>): { readonly hint: string; readonly code: Code; readonly params?: MessageParams } {
  const { text, ...coded } = messageOf(code, ...args);
  return { hint: text, ...coded };
}

/** Like `failureOf` for an event that names its text `message`. */
export function noteOf<Code extends MessageCode>(code: Code, ...args: MessageArguments<typeof SERVER_MESSAGES, Code>): { readonly message: string; readonly code: Code; readonly params?: MessageParams } {
  const { text, ...coded } = messageOf(code, ...args);
  return { message: text, ...coded };
}

/** A failure as the `reason` of a refusal. */
export function reasonFrom({ error, code, params }: Failure): { readonly reason: string } & CodedFields<MessageCode> {
  return { reason: error, ...(code !== undefined && { code }), ...(params !== undefined && { params }) };
}

/** An `error` event's text from a failure, keeping its code and parameters. */
export function noteFrom({ error, code, params }: Failure): { readonly message: string } & CodedFields<MessageCode> {
  return { message: error, ...(code !== undefined && { code }), ...(params !== undefined && { params }) };
}

/** An error that carries the code and parameters of its message, so whoever shows it can translate it. */
export class CodedError extends Error {
  readonly code: MessageCode;
  readonly params?: MessageParams;

  constructor(coded: CodedText<MessageCode>, options?: ErrorOptions) {
    super(coded.text, options);
    this.code = coded.code;
    if (coded.params) {
      this.params = coded.params;
    }
  }
}

/**
 * The parameters of a message that states what went wrong as `detail`: the error's own message, and when the server
 * wrote it, its code, which the web app translates in its place.
 */
export function detailOf(error: unknown): MessageParams {
  const { code, params } = codedFieldsOf(error);
  return { detail: error instanceof Error ? error.message : String(error), ...(code && { detailCode: code, ...params }) };
}

/** The code and parameters of a thrown error as an entry names them (`errorCode`, `errorParams`), when it is a `CodedError`. */
export function codedErrorFields(error: unknown): { readonly errorCode?: string; readonly errorParams?: MessageParams } {
  const { code, params } = codedFieldsOf(error);
  return { ...(code && { errorCode: code }), ...(params && { errorParams: params }) };
}

/** The code and parameters of a thrown error, when it is a `CodedError`. */
export function codedFieldsOf(error: unknown): CodedFields<MessageCode> {
  return error instanceof CodedError ? { code: error.code, ...(error.params && { params: error.params }) } : {};
}
