import { REMOTE_INSTANCE_PATH_PREFIX } from '@agent-remote-control/protocol/remote-link';


/** The address of a host in the hosted web app, which loads that host's own app. */
export function hostPath(instanceId: string): string {
  return `${REMOTE_INSTANCE_PATH_PREFIX}${instanceId}`;
}

/** The address of one of its conversations. */
export function hostConversationPath(instanceId: string, conversationId: string): string {
  return `${hostPath(instanceId)}/c/${encodeURIComponent(conversationId)}`;
}
