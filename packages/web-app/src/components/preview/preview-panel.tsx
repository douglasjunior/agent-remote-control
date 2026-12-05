import { useConnection } from '../../connection/connection-context.js';

import { NoticePanel } from './preview-parts.js';
import { ProxyPreview } from './proxy-preview.js';
import { DIRECT_NOTICE } from './tunnel-frame.js';
import { TunnelPreview } from './tunnel-preview.js';
import type { PreviewTaskOption } from './use-target-choices.js';


/**
 * The dev server or the build of a project, or of one of its task folders, beside the chat. A WebSocket connection
 * loads the dev server through the host's authenticated proxy; a direct WebRTC connection loads the preview through the
 * tunnel; a relayed connection shows none.
 */
export function PreviewPanel({ id, conversationId, projects, tasks, defaultProject, active = true, onDraft }: {
  readonly id: string;
  readonly conversationId: string;
  readonly projects: readonly string[];
  readonly tasks: readonly PreviewTaskOption[];
  readonly defaultProject: string | null;
  readonly active?: boolean;
  /** Hands the composer of the conversation a draft message. */
  readonly onDraft: (draft: string) => void;
}) {
  const { transport } = useConnection();

  if (transport === 'websocket') {
    return <ProxyPreview id={id} conversationId={conversationId} projects={projects} tasks={tasks} defaultProject={defaultProject} active={active} onDraft={onDraft} />;
  }
  if (transport === 'webrtc') {
    return <TunnelPreview id={id} conversationId={conversationId} projects={projects} tasks={tasks} defaultProject={defaultProject} active={active} onDraft={onDraft} />;
  }
  return <NoticePanel id={id}>{DIRECT_NOTICE}</NoticePanel>;
}
