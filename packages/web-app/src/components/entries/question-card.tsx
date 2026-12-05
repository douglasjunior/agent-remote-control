import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';
import { useEffect, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { useConnection } from '../../connection/connection-context.js';
import { serverText } from '../../i18n/server-message.js';
import { agentIdentity } from '../../lib/agent-identity.js';
import { cn } from '../../lib/utils.js';
import { AttachmentChip } from '../prompt-input/attachment-chip.js';
import { PromptInput } from '../prompt-input/prompt-input.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';

import { useQuestionInput } from './answer-input.js';
import { EntryCountdown } from './entry-countdown.js';
import { Markdown } from './markdown.js';


type QuestionEntry = Extract<ConversationEntry, { type: 'question' }>;

export type QuestionAnswer = Extract<ClientCommand, { type: 'question.answer' }>['answer'];

/**
 * One question of a round. Every question of the round is open at once; one that is answered keeps its options and
 * marks the answer, so the cards around it stay where they are.
 */
export function QuestionCard({ entry, onAnswer }: {
  readonly entry: QuestionEntry;
  readonly onAnswer: (questionId: string, answer: QuestionAnswer) => void;
}) {
  const { t } = useTranslation('feed');
  const { connection } = useConnection();
  const answering = useQuestionInput(entry.id);
  const [error, setError] = useState<string | null>(null);
  const open = !entry.closed;
  const { answer } = entry;
  const detailed = open || answer !== undefined;
  const submitting = answering?.submitting ?? false;
  const { color } = agentIdentity(entry.askerRole, entry.askerRoleName);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'question.rejected' && event.questionId === entry.id) {
      setError(serverText(event.message, event));
    }
  }), [connection, entry.id]);

  const choose = (optionIndex: number) => {
    answering?.markSubmitting();
    onAnswer(entry.id, { kind: 'option', optionIndex });
  };

  return (
    <div
      data-question-id={entry.id}
      style={{ '--c': color } as CSSProperties}
      className={cn(
        'flex min-w-0 flex-col gap-2.5 rounded-[14px] border p-[15px] text-sm sm:ml-[46px]',
        open ? 'border-attention bg-[color-mix(in_oklab,var(--attention)_9%,var(--card))]' : 'bg-card',
      )}
    >
      <p className="text-[13.5px] font-semibold text-(--c)">
        {entry.askerRoleName}
        {entry.projectName && <span className="font-normal text-muted-foreground">{` · ${entry.projectName}`}</span>}
        {' '}
        {t('questionCard.asks')}
        {entry.total > 1 && (
          <span className="ml-2 font-normal text-muted-foreground">
            {t('questionCard.position', { number: entry.number, total: entry.total })}
          </span>
        )}
      </p>
      <div className="flex flex-col gap-3">
        {detailed && entry.message && <Markdown text={entry.message} className="text-muted-foreground" />}
        <Markdown text={entry.text} className="font-heading text-base font-semibold" />
        {detailed && entry.rationale && (
          <p className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">
              {t('questionCard.whyItMatters')}
              {' '}
            </span>
            {entry.rationale}
          </p>
        )}
        {detailed && entry.options.length > 0 && (
          <div className="flex flex-col gap-2">
            {entry.options.map((option, index) => (
              <Button
                key={option}
                variant={answer?.optionNumber === index + 1 ? 'secondary' : 'outline'}
                disabled={!open || submitting}
                aria-pressed={answer?.optionNumber === index + 1 || undefined}
                className="h-auto w-full justify-start gap-3 px-3 py-2 text-left leading-snug whitespace-normal [overflow-wrap:anywhere]"
                onClick={() => choose(index + 1)}
              >
                <span aria-hidden className="font-mono text-xs text-muted-foreground">{index + 1}</span>
                <span className="min-w-0 flex-1">{option}</span>
                {answer?.optionNumber === index + 1
                  ? <Badge>{answer.assumed ? t('questionCard.assumed') : t('questionCard.yourAnswer')}</Badge>
                  : entry.recommendedIndex === index + 1 && <Badge variant="secondary">{t('questionCard.recommended')}</Badge>}
              </Button>
            ))}
          </div>
        )}
        {open && answering && (
          <PromptInput
            input={answering.input}
            layout="inline"
            label={entry.total > 1 ? t('questionCard.answerToQuestion', { number: entry.number }) : t('questionCard.yourAnswer')}
            placeholder={t('questionCard.placeholder')}
            submitLabel={t('questionCard.submit')}
          />
        )}
        {answer && answer.optionNumber === undefined && (
          <div className="flex flex-col gap-1.5 rounded-md bg-muted/50 px-3 py-2 text-sm">
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              {answer.text === ''
                ? <span className="text-muted-foreground">{t('questionCard.noAnswer')}</span>
                : (
                  <>
                    <span className="font-medium">{answer.assumed ? t('questionCard.assumedPrefix') : t('questionCard.answerPrefix')}</span>
                    {answer.text}
                  </>
                )}
            </p>
            {answer.attachments && (
              <ul aria-label={t('attachments')} className="flex flex-wrap gap-1">
                {answer.attachments.map(attachment => <AttachmentChip key={attachment.path} name={attachment.name} />)}
              </ul>
            )}
          </div>
        )}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        {open && entry.timeout && (
          <EntryCountdown
            timeout={entry.timeout}
            label={t('questionCard.timeLeft')}
            description={entry.recommendedIndex !== undefined
              ? t('questionCard.recommendedAssumed')
              : t('questionCard.carriesOn')}
          />
        )}
      </div>
    </div>
  );
}
