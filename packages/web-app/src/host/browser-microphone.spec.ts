import { browserMicrophone } from './browser-microphone.js';


describe('browserMicrophone', () => {
  afterEach(() => {
    rs.unstubAllGlobals();
  });

  const permissionsAnswering = (state: PermissionState) => ({ query: rs.fn(async () => ({ state })) });

  it('should be blocked in the browser when the browser denies the page the microphone', async () => {
    const permissions = permissionsAnswering('denied');
    rs.stubGlobal('navigator', { permissions });

    await expect(browserMicrophone.permission()).resolves.toEqual({ state: 'blocked', place: 'browser' });
    expect(permissions.query).toHaveBeenCalledWith({ name: 'microphone' });
  });

  it.each(['granted', 'prompt'] as const)('should be ready when the browser answers %s', async (state) => {
    rs.stubGlobal('navigator', { permissions: permissionsAnswering(state) });

    await expect(browserMicrophone.permission()).resolves.toEqual({ state: 'ready' });
  });

  it('should be ready, leaving the question to the recording, where the browser cannot read the permission', async () => {
    rs.stubGlobal('navigator', { permissions: { query: async () => Promise.reject(new TypeError('microphone is not a permission name')) } });
    await expect(browserMicrophone.permission()).resolves.toEqual({ state: 'ready' });

    rs.stubGlobal('navigator', {});
    await expect(browserMicrophone.permission()).resolves.toEqual({ state: 'ready' });
  });

  it('should point a refused recording at the browser', async () => {
    await expect(browserMicrophone.refusal()).resolves.toEqual({ state: 'blocked', place: 'browser' });
  });
});
