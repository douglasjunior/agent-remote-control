import type { PreviewMode } from '@agent-remote-control/protocol/preview';


/** Whether the project has recorded the command `mode` runs: the dev command for `dev`, the build command for `bundled`. */
export function isPreviewConfigured(commands: { readonly devCommand: string | null; readonly buildCommand: string | null }, mode: PreviewMode): boolean {
  return (mode === 'dev' ? commands.devCommand : commands.buildCommand) !== null;
}
