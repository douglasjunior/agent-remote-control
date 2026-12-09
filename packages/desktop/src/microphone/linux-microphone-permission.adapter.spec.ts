import { LinuxMicrophonePermission } from './linux-microphone-permission.adapter.js';
import type { IMicrophonePermission } from './microphone-permission.port.js';


describe('LinuxMicrophonePermission', () => {
  it('should leave the page\'s request as the only question', async () => {
    const permission: IMicrophonePermission = new LinuxMicrophonePermission();

    expect(permission.system).toBe('linux');
    expect(permission.openSettings).toBeUndefined();
    expect(permission.current()).toBe('unrestricted');
    await expect(permission.allow()).resolves.toBe(true);
  });
});
