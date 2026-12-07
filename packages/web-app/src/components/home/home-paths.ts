export const HOME_PATH = '/';

/** Router state of a visit to the home screen that asks for the composer to take the focus, optionally with a text to start from. */
export type HomeFocusState = { readonly focusComposer: number; readonly text?: string };

export function homeFocusState(text?: string): HomeFocusState {
  return { focusComposer: Date.now(), ...(text !== undefined && { text }) };
}

/** The value that changes with each request for the focus, `null` when the visit asks for none. */
export function homeFocusRequest(state: unknown): number | null {
  const request = (state as Partial<HomeFocusState> | null)?.focusComposer;
  return typeof request === 'number' ? request : null;
}

/** The text a request for the focus asks the composer to start with, `null` when it carries none. */
export function homeFocusText(state: unknown): string | null {
  const text = (state as Partial<HomeFocusState> | null)?.text;
  return typeof text === 'string' ? text : null;
}
