/** Set by `desktop.yml` on a release event alone (`--config.extraMetadata.arcRelease`). */
const RELEASE_FIELD = 'arcRelease';

/** Whether the app's `package.json` marks a release build. */
export function isReleaseBuild(appPackage: unknown): boolean {
  return typeof appPackage === 'object' && appPackage !== null && (appPackage as Record<string, unknown>)[RELEASE_FIELD] === true;
}
