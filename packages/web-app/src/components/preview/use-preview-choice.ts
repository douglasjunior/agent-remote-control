import type { PreviewMode } from '@agent-remote-control/protocol/preview';
import { useCallback, useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';

import { forgetPreviewService, readPreviewService, rememberPreviewService } from './preview-service-memory.js';
import { previewKey, type PreviewTarget, type PreviewView, sameTarget } from './preview-view.js';


/**
 * The preview to ask for: the one `wanted` (picked or focused), unless the server refused it here, and while the
 * project still offers it or before the server said what it offers. `undefined` lets the server open its first.
 */
export function requestedPreview(wanted: string | undefined, refused: string | undefined, view: PreviewView | null): string | undefined {
  if (wanted === undefined || wanted === refused) {
    return undefined;
  }
  return view === null || view.previews.includes(wanted) ? wanted : undefined;
}

/**
 * Which preview (web service) of `target` the panel asks for and shows in `mode`. The one the person picked
 * (`select`) or a `preview.focus` named is remembered per conversation and project, across reloads. A
 * `preview.unknownService` refusal stops asking for it in that target and mode, until a state of theirs offers it
 * again or the person picks it; in `dev`, where every web service is a preview, it is also forgotten. `service` is what
 * the panel shows: the requested preview, else the first one offered.
 */
export function usePreviewChoice(conversationId: string, target: PreviewTarget | null, mode: PreviewMode, view: PreviewView | null) {
  const { connection } = useConnection();
  const [chosen, setChosen] = useState<Readonly<Record<string, string>>>({});
  const [refused, setRefused] = useState<Readonly<Record<string, string>>>({});
  const key = target === null ? null : previewKey(target, mode);
  const wanted = target === null ? undefined : chosen[target.project] ?? readPreviewService(conversationId, target.project);
  const requested = requestedPreview(wanted, key === null ? undefined : refused[key], view);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'preview.state') {
      const stateKey = previewKey(event, event.mode);
      setRefused((known) => {
        const refusedHere = known[stateKey];
        if (refusedHere === undefined || !event.previews.includes(refusedHere)) {
          return known;
        }
        const { [stateKey]: _offered, ...others } = known;
        return others;
      });
    } else if (event.type === 'preview.focus' && event.conversationId === conversationId && event.service !== undefined) {
      const { service: focused } = event;
      setChosen(known => ({ ...known, [event.target.project]: focused }));
    } else if (
      event.type === 'preview.refused' && event.code === 'preview.unknownService' && event.service !== undefined
      && event.service === requested && target !== null && sameTarget(event, target) && (event.mode ?? 'dev') === mode
    ) {
      const { service: unknown } = event;
      setRefused(known => ({ ...known, [previewKey(target, mode)]: unknown }));
      if (mode === 'dev') {
        forgetPreviewService(conversationId, target.project);
        setChosen(({ [target.project]: _forgotten, ...known }) => known);
      }
    }
  }), [connection, conversationId, target, mode, requested]);

  const select = useCallback((next: string) => {
    if (target !== null) {
      rememberPreviewService(conversationId, target.project, next);
      setChosen(known => ({ ...known, [target.project]: next }));
      setRefused(({ [previewKey(target, mode)]: _picked, ...known }) => known);
    }
  }, [conversationId, target, mode]);

  return { requested, service: requested ?? view?.previews[0] ?? null, select };
}
