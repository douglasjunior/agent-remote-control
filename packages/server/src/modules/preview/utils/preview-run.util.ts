import { join } from 'node:path';


/** A folder of the preview: `directory` inside `folder`, or `folder` itself when `null`. */
export function directoryIn(folder: string, directory: string | null): string {
  return directory === null ? folder : join(folder, directory);
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
