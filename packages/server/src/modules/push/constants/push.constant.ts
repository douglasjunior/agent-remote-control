/** Seconds the push service keeps a push for an offline device: a question stays useful for hours, a finished turn for one. */
export const QUESTION_PUSH_TTL_SECONDS = 4 * 60 * 60;
export const TURN_PUSH_TTL_SECONDS = 60 * 60;

/**
 * A subscription goes after this many consecutive `404`/`410` answers spread over at least the grace period: a fresh
 * FCM subscription can answer `410` for a few seconds.
 */
export const PRUNE_AFTER_FAILURES = 3;
export const PRUNE_GRACE_MS = 10 * 60 * 1000;

/** The contact the push services see: the project's address, never the user's email. */
export const VAPID_SUBJECT = 'https://github.com/douglasjunior/agent-remote-control';
