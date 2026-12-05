import { useCallback, useEffect, useRef, useState } from 'react';

import { needsSetup } from '../speech/speech-format.js';
import { useSpeech } from '../speech/use-speech.js';


/**
 * Stands between the microphone button and the recorder. While speech recognition is missing, installing or failed,
 * the button opens the install dialog; once it is ready the dialog closes and recording starts, so the first voice
 * message is not lost to a second tap. Otherwise the button records at once.
 */
export function useSpeechGate(record: () => void) {
  const { speech, install, cancel } = useSpeech();
  const needed = needsSetup(speech);
  const [requested, setRequested] = useState(false);
  const [wasNeeded, setWasNeeded] = useState(needed);
  const open = requested && needed;
  const wasOpen = useRef(false);

  if (needed !== wasNeeded) {
    setWasNeeded(needed);
    if (!needed) {
      setRequested(false);
    }
  }

  const ready = speech?.setup.state === 'ready';
  useEffect(() => {
    if (wasOpen.current && !open && ready) {
      record();
    }
    wasOpen.current = open;
  }, [open, ready, record]);

  const press = useCallback(() => {
    if (needed) {
      setRequested(true);
    } else {
      record();
    }
  }, [needed, record]);

  const notNow = useCallback(() => {
    setRequested(false);
    record();
  }, [record]);

  return {
    open,
    setup: speech?.setup,
    platform: speech?.platform ?? '',
    press,
    install: useCallback(() => install(), [install]),
    cancel,
    notNow,
    close: useCallback(() => setRequested(false), []),
  };
}
