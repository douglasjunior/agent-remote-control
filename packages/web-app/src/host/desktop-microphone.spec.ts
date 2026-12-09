import { fakeDesktopApi } from '../test/fake-desktop-api.js';

import { desktopMicrophone } from './desktop-microphone.js';


describe('desktopMicrophone', () => {
  it.each([
    ['darwin', 'macos'],
    ['win32', 'windows'],
  ] as const)('should be blocked in the settings of %s when the system denies the app, and open them', async (platform, place) => {
    const api = fakeDesktopApi({ platform });
    api.microphoneState = 'denied';
    const microphone = desktopMicrophone(api);

    const permission = await microphone.permission();

    expect(permission).toMatchObject({ state: 'blocked', place });
    expect(microphone.refusal).toMatchObject({ state: 'blocked', place });
    if (permission.state === 'blocked') {
      permission.openSettings?.();
    }
    expect(api.microphoneSettingsOpened).toBe(1);
  });

  it.each(['granted', 'not-determined', 'unrestricted'] as const)('should be ready while the system answers %s', async (state) => {
    const api = fakeDesktopApi();
    api.microphoneState = state;

    await expect(desktopMicrophone(api).permission()).resolves.toEqual({ state: 'ready' });
  });

  it('should be ready when the app does not answer, and name the system without settings to open on Linux', async () => {
    const api = { ...fakeDesktopApi({ platform: 'linux' }), microphone: async () => null };

    const microphone = desktopMicrophone(api);

    await expect(microphone.permission()).resolves.toEqual({ state: 'ready' });
    expect(microphone.refusal).toEqual({ state: 'blocked', place: 'system' });
  });
});
