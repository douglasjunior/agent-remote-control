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
