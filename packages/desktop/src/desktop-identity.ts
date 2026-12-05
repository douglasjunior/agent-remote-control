/** The Windows application id that groups the app's toast notifications. */
export const APP_USER_MODEL_ID = 'work.douglasjunior.arc';

/** The user agent of the window; the web app finds `ARCDesktop/` in it and leaves notifications to the app. */
export function desktopUserAgent(base: string, version: string): string {
  return `${base} ARCDesktop/${version}`;
}
