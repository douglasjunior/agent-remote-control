import type { PushPayload } from '@agent-remote-control/protocol/push';


/** The texts of a native notification, the same the push service worker (`packages/web/public/push-sw.js`) shows. */
export const NOTIFICATION_TEXTS: Readonly<Record<PushPayload['type'], { readonly title: string; readonly body: string }>> = {
  question: { title: 'An agent has a question', body: 'Open the conversation to answer it.' },
  turn: { title: 'The agents finished', body: 'Open the conversation to see the result.' },
  setup: { title: 'An agent cannot start', body: 'Open the conversation to see what its CLI needs.' },
  login: { title: 'An agent needs you to log in', body: 'Open the conversation to log the agent in again.' },
  quota: { title: 'An agent hit its usage limit', body: 'Open the conversation to see when it can go on.' },
  failed: { title: 'An agent stopped with an error', body: 'Open the conversation to see what happened.' },
};
