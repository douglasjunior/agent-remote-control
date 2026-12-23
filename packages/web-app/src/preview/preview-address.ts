import { withoutQueryParam, withQueryParam } from '@agent-remote-control/protocol/preview';


const SESSION_PARAM = '__arc_session';

/** The address that loads `path` in the preview origin for a session, which its service worker reads from the query. */
export function previewSessionAddress(origin: string, sessionId: string, path: string): string {
  return `${origin}${withQueryParam(path, SESSION_PARAM, sessionId)}`;
}

/** The path a page reports, as the app wrote it: the first page of a session still carries the session in its query. */
export function pageAddress(path: string): string {
  return withoutQueryParam(path, SESSION_PARAM);
}

/** What a person typed as a path of the preview; of a whole address, only the path counts, since a preview shows one app. */
export function typedPath(typed: string): string {
  const path = typed.trim().replace(/^https?:\/\/[^/?#]*/i, '');
  return `/${path.replace(/^[/\\]+/, '')}`;
}
