import { type MouseEvent, useCallback, useEffect, useRef, useState } from 'react';

import { copyText } from './copy-text.js';


export type CopyStatus = 'idle' | 'copied' | 'failed';

export const COPY_STATUS_RESET_MS = 2_000;

/** Copy action for a button: `copy` runs from its click, `status` tells what to show next to it. */
export function useCopyText(text: string) {
  const [status, setStatus] = useState<CopyStatus>('idle');
  const [prevText, setPrevText] = useState(text);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeText = useRef(text);

  if (prevText !== text) {
    setPrevText(text);
    setStatus('idle');
  }

  useEffect(() => {
    activeText.current = text;
    return () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [text]);

  const copy = useCallback(async (event: MouseEvent<HTMLElement>) => {
    const copied = await copyText(text, event.currentTarget);
    if (activeText.current !== text) {
      return;
    }
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
    setStatus(copied ? 'copied' : 'failed');
    timer.current = setTimeout(() => {
      timer.current = null;
      setStatus('idle');
    }, COPY_STATUS_RESET_MS);
  }, [text]);

  return { status, copy };
}
