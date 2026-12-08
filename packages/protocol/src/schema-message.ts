import { type CodedText, type MessageArguments, type MessageParams, renderMessage } from './message-text.js';
import { messageOf, type MessageCode, SERVER_MESSAGES } from './server-message.js';


type SchemaCode = Extract<MessageCode, `settings.schema.${string}`>;

/**
 * The message of a schema check, written as its code and parameters. Zod carries a message as a string, so each side
 * that reports a failed check reads it back with `decodeSchemaMessage` and translates the code.
 */
export function schemaMessage<Code extends SchemaCode>(code: Code, ...args: MessageArguments<typeof SERVER_MESSAGES, Code>): string {
  const { text: _text, ...coded } = messageOf(code, ...args);
  return JSON.stringify(coded);
}

/** What a failed check says: the decoded message, or the message as it is when zod wrote it. */
export function describeIssue(message: string): { readonly text: string; readonly code?: SchemaCode; readonly params?: MessageParams } {
  return decodeSchemaMessage(message) ?? { text: message };
}

/** The English text, code and parameters of a message `schemaMessage` wrote; `null` for any other message, such as one zod wrote. */
export function decodeSchemaMessage(message: string): CodedText<SchemaCode> | null {
  try {
    const { code, params } = JSON.parse(message) as { code?: unknown; params?: Record<string, string | number> };
    if (typeof code === 'string' && code.startsWith('settings.schema.') && Object.hasOwn(SERVER_MESSAGES, code)) {
      const schemaCode = code as SchemaCode;
      return { text: renderMessage(SERVER_MESSAGES[schemaCode], params), code: schemaCode, ...(params && { params }) };
    }
  } catch {
    // Not a message of ours.
  }
  return null;
}
