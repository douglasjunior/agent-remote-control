import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { settingsPath, settingsState } from '../settings-hub/settings-paths.js';
import { useSpeech } from '../speech/use-speech.js';


/**
 * Stands between the microphone button and the recorder. No agent hears audio, so a voice message is worth recording
 * only when the host turns it into text: the button records while speech recognition is ready, and otherwise opens
 * `SpeechInstallDialog`, which installs it, follows the install, or says it is off or not offered for this system and
 * leads to Settings › Speech. Once the setup becomes ready the dialog closes and recording starts, so the first voice
 * message is not lost to a second tap. Until the host reports its speech recognition the button is unavailable.
 */
export function useSpeechGate(record: () => Promise<void>) {
  const { speech, install, cancel } = useSpeech();
  const navigate = useNavigate();
  const location = useLocation();
  const ready = speech?.setup.state === 'ready';
  const [requested, setRequested] = useState(false);
  const open = requested && speech !== null && !ready;
  const wasOpen = useRef(false);

  useEffect(() => {
    if (wasOpen.current && !open && ready) {
      setRequested(false);
      void record();
    }
    wasOpen.current = open;
  }, [open, ready, record]);

  const press = useCallback(() => {
    if (ready) {
      void record();
    } else {
      setRequested(true);
    }
  }, [ready, record]);

  const close = useCallback(() => setRequested(false), []);

  return {
    available: speech !== null,
    open,
    setup: speech?.setup,
    platform: speech?.platform ?? '',
    press,
    install: useCallback(() => install(), [install]),
    cancel,
    close,
    openSettings: useCallback(() => {
      setRequested(false);
      void navigate(settingsPath('speech'), { state: settingsState(location) });
    }, [navigate, location]),
  };
}
