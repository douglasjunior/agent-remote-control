import { useOutletContext } from 'react-router';


/** What `AppLayout` offers the page it renders. */
export type AppOutletContext = {
  /** The width in px the conversation list takes beside the page while it is docked and open, else 0. */
  readonly conversationListWidth: number;
  /** Opens the conversation list: the docked panel or the drawer. */
  readonly showConversations: () => void;
  /** The end of the top bar, where a page places its own actions with `HeaderActions`; `null` until the bar is on screen. */
  readonly headerActions: HTMLElement | null;
};

export function useAppOutlet(): AppOutletContext {
  return useOutletContext<AppOutletContext>();
}
