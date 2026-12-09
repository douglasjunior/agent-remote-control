import { LinuxMicrophonePermission } from './linux-microphone-permission.adapter.js';


describe('LinuxMicrophonePermission', () => {
  it('should leave the page\'s request as the only question', async () => {
    const permission = new LinuxMicrophonePermission();

    expect(permission).toMatchObject({ system: 'linux', opensSettings: false });
    expect(permission.current()).toBe('unrestricted');
    await expect(permission.allow()).resolves.toBe(true);
    expect(() => permission.openSettings()).not.toThrow();
  });
});
