import type { CodedText } from '@agent-remote-control/protocol/message-text';
import type { MessageCode } from '@agent-remote-control/protocol/server-message';
import { join } from 'node:path';


/** A folder of the preview: `directory` inside `folder`, or `folder` itself when `null`. */
export function directoryIn(folder: string, directory: string | null): string {
  return directory === null ? folder : join(folder, directory);
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A failure as the `error` and the coded fields of a state. */
export function codedError(failure: CodedText<MessageCode>): { readonly error: string; readonly code: MessageCode; readonly params?: CodedText<MessageCode>['params'] } {
  return { error: failure.text, code: failure.code, ...(failure.params && { params: failure.params }) };
}

/** The `code` of an error when it is a string, `UNKNOWN` otherwise: what may be reported of an error whose message could hold a value. */
export function errorCodeOf(error: unknown): string {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' ? code : 'UNKNOWN';
}
