import { isReleaseBuild } from './release-build.js';


describe('isReleaseBuild', () => {
  it('should be true only for a package.json the release workflow marked', () => {
    expect(isReleaseBuild({ name: 'arc-desktop', arcRelease: true })).toBe(true);
  });

  it.each([
    { name: 'arc-desktop' },
    { arcRelease: 'true' },
    { arcRelease: false },
    null,
    'arcRelease',
  ])('should be false for %o', (appPackage) => {
    expect(isReleaseBuild(appPackage)).toBe(false);
  });
});
