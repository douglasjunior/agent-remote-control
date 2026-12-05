/** The desktop app's window marks its user agent with `ARCDesktop/<version>`, and the app shows native notifications. */
export function isDesktopApp(): boolean {
  return /\bARCDesktop\//.test(navigator.userAgent);
}
