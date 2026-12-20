import { useEffect, useRef, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { randomId } from '../../lib/random-id.js';


/**
 * Whether some key of the services of `project` has no value, from the value-free read of its keys and from the
 * broadcast of a change. No value passes through here.
 */
export function useVariablesMissing(project: string): boolean {
  const { connection, status } = useConnection();
  const [missing, setMissing] = useState(false);
  const reading = useRef<string | null>(null);

  useEffect(() => {
    if (status !== 'open') {
      return;
    }
    const requestId = randomId();
    reading.current = requestId;
    connection.send({ type: 'project.variables.keys', requestId, project });
  }, [connection, project, status]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'project.variables.keyList' && event.requestId === reading.current) {
      reading.current = null;
      setMissing(event.missing);
    } else if (event.type === 'project.variables.changed' && event.project === project) {
      setMissing(event.missing);
    }
  }), [connection, project]);

  return missing;
}
