import { useConnection } from '../../connection/connection-context.js';
import { isLocalPage } from '../../lib/is-local-page.js';

import { LocalPreview } from './local-preview.js';
import { Notice, Shell } from './preview-parts.js';
import { DIRECT_NOTICE } from './remote-frame.js';
import { RemotePreview } from './remote-preview.js';
import type { PreviewTaskOption } from './use-target-choices.js';


export const REMOTE_NOTICE = 'Preview opens on the computer that runs the server, or over a direct remote connection to it.';

function Notified({ id, children }: { readonly id: string; readonly children: string }) {
  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center border-b px-3 py-2">
        <h2 className="font-heading text-sm font-semibold">Preview</h2>
      </div>
      <Notice>{children}</Notice>
    </Shell>
  );
}

/**
 * The dev server or the build of a project, or of one of its task folders, beside the chat. A page opened on the
 * machine that runs the server loads the dev server directly; a remote page loads the preview through a direct
 * connection to the host and shows none through a relay; any other page has no way to reach it.
 */
export function PreviewPanel({ id, conversationId, projects, tasks, defaultProject }: {
  readonly id: string;
  readonly conversationId: string;
  readonly projects: readonly string[];
  readonly tasks: readonly PreviewTaskOption[];
  readonly defaultProject: string | null;
}) {
  const { transport } = useConnection();

  if (transport === 'websocket' && isLocalPage()) {
    return <LocalPreview id={id} conversationId={conversationId} projects={projects} tasks={tasks} defaultProject={defaultProject} />;
  }
  if (transport === 'webrtc') {
    return <RemotePreview id={id} conversationId={conversationId} projects={projects} tasks={tasks} defaultProject={defaultProject} />;
  }
  return <Notified id={id}>{transport === 'turn' ? DIRECT_NOTICE : REMOTE_NOTICE}</Notified>;
}
