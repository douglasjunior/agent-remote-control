import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCopyText } from '../../lib/use-copy-text.js';
import { Button } from '../ui/button.js';

import type { PreviewOutput } from './use-preview-output.js';


/** How close to the end, in pixels, still counts as reading the end, which keeps the log following new lines. */
const FOLLOW_SLACK_PX = 8;

/**
 * The output of a setup step or a phase of a service: it follows new lines while the reader is at its end, and offers
 * to jump back there otherwise (an output that starts over follows again); with a note when its beginning was cut, and
 * a button to copy it. It announces nothing by itself: a reader reads it on focus.
 */
export function PreviewLog({ name, output }: { readonly name: string; readonly output: PreviewOutput }) {
  const { t } = useTranslation('preview');
  const log = useRef<HTMLPreElement>(null);
  const [following, setFollowing] = useState(true);
  const text = output.lines.join('\n');
  if (output.lines.length === 0 && !following) {
    setFollowing(true);
  }

  useLayoutEffect(() => {
    if (following && log.current !== null) {
      log.current.scrollTop = log.current.scrollHeight;
    }
  }, [following, text]);

  const onScroll = () => {
    const element = log.current!;
    setFollowing(element.scrollHeight - element.scrollTop - element.clientHeight <= FOLLOW_SLACK_PX);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {output.refusal !== null && <p role="alert" className="text-xs text-destructive">{output.refusal}</p>}
      {output.cut && <p className="text-xs text-muted-foreground">{t('log.cut')}</p>}
      {output.lines.length === 0
        ? output.refusal === null && <p className="text-xs text-muted-foreground">{t('log.empty')}</p>
        : (
          <pre
            ref={log}
            role="log"
            aria-live="off"
            aria-label={t('log.label', { name })}
            tabIndex={0}
            onScroll={onScroll}
            className="max-h-72 overflow-auto rounded-md bg-muted/50 p-2 font-mono text-xs whitespace-pre-wrap text-muted-foreground"
          >
            {text}
          </pre>
        )}
      <div className="flex flex-wrap items-center gap-2">
        {!following && <Button variant="ghost" size="sm" onClick={() => setFollowing(true)}>{t('log.jumpToLatest')}</Button>}
        {output.lines.length > 0 && <CopyLogButton log={text} />}
      </div>
    </div>
  );
}

function CopyLogButton({ log }: { readonly log: string }) {
  const { t } = useTranslation('preview');
  const { status, copy } = useCopyText(log);
  return (
    <>
      <Button variant="outline" size="sm" onClick={copy}>{status === 'copied' ? t('actions.copied', { ns: 'common' }) : t('log.copy')}</Button>
      {status === 'failed' && <span role="alert" className="text-xs text-destructive">{t('log.copyFailed')}</span>}
    </>
  );
}
