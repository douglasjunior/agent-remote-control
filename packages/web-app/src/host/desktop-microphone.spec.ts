import { fakeDesktopApi } from '../test/fake-desktop-api.js';

import { DesktopAppMicrophone } from './desktop-microphone.js';


describe('DesktopAppMicrophone', () => {
  it.each(['macos', 'windows'] as const)('should be blocked in the settings of %s when the system denies the app, and open them', async (system) => {
    const api = fakeDesktopApi({ system });
    api.microphoneState = 'denied';
    const microphone = new DesktopAppMicrophone(api);

    const permission = await microphone.permission();
    const refusal = await microphone.refusal();

    expect(permission).toMatchObject({ state: 'blocked', place: system });
    expect(refusal).toMatchObject({ state: 'blocked', place: system });
    refusal?.openSettings?.();
    expect(api.microphoneSettingsOpened).toBe(1);
  });

  it.each(['granted', 'not-determined', 'unrestricted'] as const)('should be ready while the system answers %s', async (state) => {
    const api = fakeDesktopApi();
    api.microphoneState = state;

    await expect(new DesktopAppMicrophone(api).permission()).resolves.toEqual({ state: 'ready' });
  });

  it('should point a refusal on Linux at its own place, with no settings to open', async () => {
    await expect(new DesktopAppMicrophone(fakeDesktopApi({ system: 'linux' })).refusal()).resolves.toEqual({ state: 'blocked', place: 'linux' });
  });

  it('should be ready, and have nothing to tell, when the app does not answer the page', async () => {
    const microphone = new DesktopAppMicrophone({ ...fakeDesktopApi(), microphone: async () => null });

    await expect(microphone.permission()).resolves.toEqual({ state: 'ready' });
    await expect(microphone.refusal()).resolves.toBeNull();
  });
});
