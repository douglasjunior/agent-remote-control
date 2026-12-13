import type { PreviewMode } from '@agent-remote-control/protocol/preview';


/** The key of the preview of a folder in a mode, which the services of the module keep their state by. */
export function previewKey(folder: string, mode: PreviewMode): string {
  return `${mode}:${folder}`;
}
