import { useTranslation } from 'react-i18next';

import type { FirstMessage } from '../conversations/conversations-context.js';


/** The first message of a conversation, shown while it waits for the squad to be applied or the agents to be configured. */
export function HeldMessageNotice({ message }: { readonly message: FirstMessage }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="mx-4 mb-2 rounded-lg border border-dashed bg-muted/40 px-3 py-2 text-sm">
      <p className="font-medium">{t('heldMessage.title')}</p>
      <p className="mt-0.5 line-clamp-2 text-muted-foreground">{message.text || t('heldMessage.attachments', { count: message.attachments?.length ?? 0 })}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{t('heldMessage.note')}</p>
    </div>
  );
}
