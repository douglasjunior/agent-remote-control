import { conversationPath } from '../../conversations/conversation-paths.js';


/** The remote link opening a conversation: the app's routes live under the instance path the link points at. */
export function remoteLinkForConversation(link: string, conversationId: string): string {
  const url = new URL(link);
  url.pathname = url.pathname.replace(/\/+$/, '') + conversationPath(conversationId);
  return url.toString();
}
