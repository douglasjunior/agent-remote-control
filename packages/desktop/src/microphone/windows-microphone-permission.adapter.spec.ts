import type { SystemMicrophoneStatus } from './microphone-permission.port.js';
import { WindowsMicrophonePermission } from './windows-microphone-permission.adapter.js';


describe('WindowsMicrophonePermission', () => {
  it.each([
    ['granted', 'granted', true],
    ['denied', 'denied', false],
    ['restricted', 'denied', false],
    ['not-determined', 'not-determined', true],
    ['unknown', 'unrestricted', true],
  ] as const)('should read %s as %s, leaving an undecided one to Windows', async (status: SystemMicrophoneStatus, current, allowed) => {
    const permission = new WindowsMicrophonePermission(() => status, () => undefined);

    expect(permission.current()).toBe(current);
    await expect(permission.allow()).resolves.toBe(allowed);
  });

  it('should open the microphone privacy settings', () => {
    const opened: string[] = [];

    const permission = new WindowsMicrophonePermission(() => 'denied', address => opened.push(address));
    permission.openSettings();

    expect(permission).toMatchObject({ system: 'windows', opensSettings: true });
    expect(opened).toEqual(['ms-settings:privacy-microphone']);
  });
});
