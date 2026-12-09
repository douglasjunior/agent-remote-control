import { fakeDesktopApi } from '../test/fake-desktop-api.js';

import { DesktopAppMicrophone } from './desktop-microphone.js';


describe('DesktopAppMicrophone', () => {
  it.each(['macos', 'windows'] as const)('should be blocked in the settings of %s when the system denies the app, and open them', async (system) => {
    const api = fakeDesktopApi({ system });
    api.microphoneState = 'denied';

    const permission = await new DesktopAppMicrophone(api).permission();

    expect(permission).toMatchObject({ state: 'blocked', place: system });
    if (permission.state === 'blocked') {
      permission.openSettings?.();
    }
    expect(api.microphoneSettingsOpened).toBe(1);
  });

  it.each(['granted', 'not-determined', 'unrestricted'] as const)('should be ready while the system answers %s, saying where to allow a refusal', async (state) => {
    const api = fakeDesktopApi({ system: 'windows' });
    api.microphoneState = state;

    await expect(new DesktopAppMicrophone(api).permission()).resolves.toMatchObject({ state: 'ready', refusal: { state: 'blocked', place: 'windows' } });
  });

  it('should point a refusal on a system without settings at its place, with nothing to open', async () => {
    const permission = await new DesktopAppMicrophone(fakeDesktopApi({ system: 'linux', opensSettings: false })).permission();

    expect(permission).toEqual({ state: 'ready', refusal: { state: 'blocked', place: 'linux' } });
  });
});
