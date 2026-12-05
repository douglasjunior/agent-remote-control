import { chromiumSwitches } from './command-line-switches.js';


describe('chromiumSwitches', () => {
  it('should use a mock keychain for a run from source on macOS', () => {
    expect(chromiumSwitches('darwin', false)).toEqual(['use-mock-keychain']);
  });

  it('should leave the keychain of an installed app alone', () => {
    expect(chromiumSwitches('darwin', true)).toEqual([]);
  });

  it.each(['linux', 'win32'] as const)('should set nothing on %s', (platform) => {
    expect(chromiumSwitches(platform, false)).toEqual([]);
  });
});
