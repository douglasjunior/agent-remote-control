const SERVICE_KEY_PREFIX = 'arc.previewService.';

function serviceKey(conversationId: string, project: string): string {
  return `${SERVICE_KEY_PREFIX}${conversationId}.${project}`;
}

/** The preview (a web service) last shown for `project` in the conversation, if any. */
export function readPreviewService(conversationId: string, project: string): string | undefined {
  try {
    return localStorage.getItem(serviceKey(conversationId, project)) ?? undefined;
  } catch {
    return undefined;
  }
}

export function forgetPreviewService(conversationId: string, project: string): void {
  try {
    localStorage.removeItem(serviceKey(conversationId, project));
  } catch {
    // Storage can be blocked; nothing was kept then.
  }
}

export function rememberPreviewService(conversationId: string, project: string, service: string): void {
  try {
    localStorage.setItem(serviceKey(conversationId, project), service);
  } catch {
    // Storage can be blocked; the choice then lasts until reload.
  }
}
