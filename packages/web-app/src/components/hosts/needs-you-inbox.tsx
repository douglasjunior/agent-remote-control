import type { PendingQuestion } from '@agent-remote-control/protocol/pending-question';
import { BellRing, CircleCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { displayName, type KnownHost } from '../../connection/known-hosts.js';

import { hostConversationPath } from './host-paths.js';


export type InboxItem = { readonly host: KnownHost; readonly question: PendingQuestion };

/** The questions agents of any computer wait on the user for, in one list, the oldest first. */
export function NeedsYouInbox({ items }: { readonly items: readonly InboxItem[] }) {
  const { t } = useTranslation('access');
  return (
    <section aria-labelledby="needs-you-title" className="flex flex-col gap-2">
      <h2 id="needs-you-title" className="flex items-center gap-2 px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        <BellRing aria-hidden className="size-3.5" />
        {items.length > 0 ? t('needsYou.titleWithCount', { count: items.length }) : t('needsYou.title')}
      </h2>
      {items.length === 0
        ? (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-card px-4 py-3 text-sm text-muted-foreground ring-1 ring-foreground/10">
            <CircleCheck aria-hidden className="size-4 shrink-0 text-good" />
            {t('needsYou.empty')}
          </p>
        )
        : (
          <ul className="divide-y rounded-xl bg-card ring-1 ring-foreground/10">
            {items.map(({ host, question }) => (
              <li key={`${host.instanceId}:${question.conversationId}:${question.entryId}`}>
                <a
                  href={hostConversationPath(host.instanceId, question.conversationId)}
                  className="flex flex-col gap-1 px-4 py-3 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                >
                  <span className="text-xs text-muted-foreground">
                    {`${displayName(host)} · ${question.conversationTitle}`}
                  </span>
                  <span className="text-sm font-medium">{t('needsYou.asks', { role: question.askerRoleName })}</span>
                  <span className="line-clamp-2 text-sm text-muted-foreground">{question.text}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
