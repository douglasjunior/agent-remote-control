export function conversationPath(conversationId: string): string {
  return `/c/${conversationId}`;
}

/** The preview of a conversation: its own pane on a narrow window, a side panel on a wide one. */
export function previewPath(conversationId: string): string {
  return `${conversationPath(conversationId)}/preview`;
}

/** The squad of a conversation: its own pane on a narrow window, the side panel on a wide one. */
export function squadPath(conversationId: string): string {
  return `${conversationPath(conversationId)}/squad`;
}
