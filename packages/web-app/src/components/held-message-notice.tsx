import type { FirstMessage } from '../conversations/conversations-context.js';


/** The first message of a conversation, shown while it waits for the squad to be applied or the agents to be configured. */
export function HeldMessageNotice({ message }: { readonly message: FirstMessage }) {
  return (
    <div role="status" className="mx-4 mb-2 rounded-lg border border-dashed bg-muted/40 px-3 py-2 text-sm">
      <p className="font-medium">Waiting for the agents to be configured</p>
      <p className="mt-0.5 line-clamp-2 text-muted-foreground">{message.text || `${message.attachments?.length ?? 0} attached file(s)`}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">Your message is sent as soon as they are.</p>
    </div>
  );
}
