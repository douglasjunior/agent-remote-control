import { useCallback } from 'react';

import { useConnection } from '../../connection/connection-context.js';


/** Speech recognition on the host: its state, as the server last said, and the commands that change it. */
export function useSpeech() {
  const { connection, speech } = useConnection();
  const install = useCallback(
    (options: { readonly model?: string; readonly cuda?: boolean } = {}) =>
      connection.send({ type: 'speech.install', ...(options.model !== undefined && { model: options.model }), ...(options.cuda && { cuda: true }) }),
    [connection],
  );
  const cancel = useCallback(() => connection.send({ type: 'speech.cancel' }), [connection]);
  const remove = useCallback(() => connection.send({ type: 'speech.remove' }), [connection]);
  return { speech, install, cancel, remove };
}
