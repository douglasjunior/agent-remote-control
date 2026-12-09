import { useCallback, useState } from 'react';

import type { MicrophoneBlocked } from '../../host/app-host.js';
import { useHost } from '../../host/host-context.js';

import type { VoiceRecorderStart } from './use-voice-recorder.js';


/**
 * Stands between a recording and the microphone of this device. The permission is read first, so a microphone the
 * browser or the system blocks opens `MicrophoneBlockedDialog` with how to allow it instead of a recording. A start
 * refused anyway (the system's permission for the browser, which no API reads, or macOS's first question answered no)
 * reads the permission again and opens the dialog too. While the permission is read, `checking` holds the microphone
 * button, so a second tap does not open a second recording.
 */
export function useMicrophoneGate(start: () => Promise<VoiceRecorderStart>) {
  const { microphone } = useHost();
  const [blocked, setBlocked] = useState<MicrophoneBlocked | null>(null);
  const [checking, setChecking] = useState(false);

  const record = useCallback(async () => {
    setChecking(true);
    try {
      const before = await microphone.permission();
      if (before.state === 'blocked') {
        setBlocked(before);
        return;
      }
      if ((await start()) === 'denied') {
        const after = await microphone.permission();
        setBlocked(after.state === 'blocked' ? after : await microphone.refusal());
      }
    } finally {
      setChecking(false);
    }
  }, [microphone, start]);

  return {
    record,
    checking,
    blocked,
    close: useCallback(() => setBlocked(null), []),
  };
}
