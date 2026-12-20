import type { PreviewMode } from '@agent-remote-control/protocol/preview';
import { useCallback, useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';

import { previewKey, type PreviewTarget, type PreviewView, sameTarget } from './preview-view.js';


const NO_CHOICES: Readonly<Record<string, string>> = {};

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
 * Which preview (web service) of `target` the panel asks for and shows in `mode`. The server keeps the one the person
 * picked (`select`) or an agent showed per conversation and project: the panel asks for the conversation's choices when
 * the connection opens and takes each `preview.choices` of the conversation, which the server sends whenever a choice changes, an agent's `preview_show` included. A
 * `preview.unknownService` refusal stops asking for it in that target and mode, until a state of theirs offers it
 * again or the person picks it. `service` is what the panel shows: the requested preview, else the first one offered.
 */
export function usePreviewChoice(conversationId: string, target: PreviewTarget | null, mode: PreviewMode, view: PreviewView | null) {
  const { connection, status } = useConnection();
  const [known, setKnown] = useState<{ readonly conversationId: string; readonly choices: Readonly<Record<string, string>> }>({ conversationId, choices: {} });
  const [refused, setRefused] = useState<Readonly<Record<string, string>>>({});
  const key = target === null ? null : previewKey(target, mode);
  const chosen = known.conversationId === conversationId ? known.choices : NO_CHOICES;
  const wanted = target === null ? undefined : chosen[target.project];
  const requested = requestedPreview(wanted, key === null ? undefined : refused[key], view);

  useEffect(() => {
    if (status === 'open') {
      connection.send({ type: 'preview.choices', conversationId });
    }
  }, [connection, status, conversationId]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'preview.choices' && event.conversationId === conversationId) {
      setKnown({ conversationId, choices: event.choices });
    } else if (event.type === 'preview.state') {
      const stateKey = previewKey(event, event.mode);
      setRefused((current) => {
        const refusedHere = current[stateKey];
        if (refusedHere === undefined || !event.previews.includes(refusedHere)) {
          return current;
        }
        const { [stateKey]: _offered, ...others } = current;
        return others;
      });
    } else if (
      event.type === 'preview.refused' && event.code === 'preview.unknownService' && event.service !== undefined
      && event.service === requested && target !== null && sameTarget(event, target) && (event.mode ?? 'dev') === mode
    ) {
      const { service: unknown } = event;
      setRefused(current => ({ ...current, [previewKey(target, mode)]: unknown }));
    }
  }), [connection, conversationId, target, mode, requested]);

  const select = useCallback((next: string) => {
    if (target !== null) {
      connection.send({ type: 'preview.choose', conversationId, project: target.project, service: next });
      setKnown(current => ({ conversationId, choices: { ...(current.conversationId === conversationId ? current.choices : NO_CHOICES), [target.project]: next } }));
      setRefused(({ [previewKey(target, mode)]: _picked, ...others }) => others);
    }
  }, [connection, conversationId, target, mode]);

  return { requested, service: requested ?? view?.previews[0] ?? null, select };
}
