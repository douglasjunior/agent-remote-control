import { type PreviewMode, type PreviewOutputSource } from '@agent-remote-control/protocol/preview';
import { useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { serverText } from '../../i18n/server-message.js';
import { randomId } from '../../lib/random-id.js';

import type { PreviewTarget } from './preview-view.js';


/** The most lines the panel keeps of one output; past it, the oldest go. */
const MAX_LINES = 4_096;

/** The output of one source, as read so far. */
export type PreviewOutput = {
  readonly lines: readonly string[];
  /** Its beginning was dropped. */
  readonly cut: boolean;
  /** Why the server would not give it. */
  readonly refusal: string | null;
};

const EMPTY: PreviewOutput = { lines: [], cut: false, refusal: null };

/**
 * The output of a setup step or of a phase of a service of the preview of `target` in `mode`, read live while `enabled`
 * and the connection is open: a reading starts on each of those, with an id of its own, and stops when any changes.
 * What was read stays until the next reading starts over.
 */
export function usePreviewOutput(target: PreviewTarget, mode: PreviewMode, source: PreviewOutputSource, enabled: boolean): PreviewOutput {
  const { connection, status } = useConnection();
  const [output, setOutput] = useState<PreviewOutput>(EMPTY);
  const { project } = target;
  const conversationId = target.task?.conversationId;
  const taskId = target.task?.taskId;
  const sourceName = source.kind === 'setup' ? source.step : source.service;
  const phase = source.kind === 'service' ? source.phase : undefined;

  useEffect(() => {
    if (!enabled || status !== 'open') {
      return undefined;
    }
    const watchId = randomId();
    const unsubscribe = connection.onEvent((event) => {
      if (event.type === 'preview.output' && event.watchId === watchId) {
        setOutput(current => ({
          lines: (event.reset ? event.lines : [...current.lines, ...event.lines]).slice(-MAX_LINES),
          cut: event.reset ? event.cut : current.cut || current.lines.length + event.lines.length > MAX_LINES,
          refusal: null,
        }));
      } else if (event.type === 'preview.output.refused' && event.watchId === watchId) {
        setOutput({ ...EMPTY, refusal: serverText(event.reason, event) });
      }
    });
    const task = conversationId !== undefined && taskId !== undefined ? { conversationId, taskId } : undefined;
    const watched: PreviewOutputSource = phase === undefined ? { kind: 'setup', step: sourceName } : { kind: 'service', service: sourceName, phase };
    connection.send({ type: 'preview.output.watch', watchId, project, ...(task !== undefined && { task }), mode, source: watched });
    return () => {
      unsubscribe();
      connection.send({ type: 'preview.output.unwatch', watchId });
    };
  }, [connection, conversationId, enabled, mode, phase, project, sourceName, status, taskId]);

  return output;
}
