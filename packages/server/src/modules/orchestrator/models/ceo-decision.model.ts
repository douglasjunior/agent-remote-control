import type { UserQuestion } from './user-question.model.js';


export type DelegationSessionMode = 'resume' | 'new';

/** What happens to the work of an agent already running when it is delegated again: it finishes first, or stops now. */
export type DelegationOnBusy = 'wait' | 'interrupt';

export type DelegationResult = {
  readonly delegateToRole: string;
  readonly projectName: string | undefined;
  readonly taskSpec: string;
  readonly summary: string;
  readonly sessionMode?: DelegationSessionMode;
  /** The artifact the agent works on and holds while it runs. */
  readonly artifactId?: string;
  readonly onBusy?: DelegationOnBusy;
};

/** `message` is the text outside the protocol tags, addressed to the user. */
export type CeoDecision =
  | { readonly kind: 'delegate'; readonly message: string; readonly delegations: readonly DelegationResult[] }
  | { readonly kind: 'reply'; readonly message: string; readonly attachments: readonly string[] }
  | { readonly kind: 'ask'; readonly message: string; readonly questions: readonly UserQuestion[] }
  | { readonly kind: 'invalid'; readonly reason: string };
