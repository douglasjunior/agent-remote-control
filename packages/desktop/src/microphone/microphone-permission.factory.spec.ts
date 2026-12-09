import { LinuxMicrophonePermission } from './linux-microphone-permission.adapter.js';
import { MacMicrophonePermission } from './mac-microphone-permission.adapter.js';
import { createMicrophonePermission } from './microphone-permission.factory.js';
import { WindowsMicrophonePermission } from './windows-microphone-permission.adapter.js';


describe('createMicrophonePermission', () => {
  const system = { status: () => 'denied' as const, ask: async () => false };
  const openExternal = () => undefined;

  it.each([
    ['darwin', MacMicrophonePermission],
    ['win32', WindowsMicrophonePermission],
    ['linux', LinuxMicrophonePermission],
  ] as const)('should give %s its own permission', (platform, adapter) => {
    expect(createMicrophonePermission({ platform, system, openExternal })).toBeInstanceOf(adapter);
  });

  it('should read the Windows status through the system', () => {
    expect(createMicrophonePermission({ platform: 'win32', system, openExternal }).current()).toBe('denied');
  });
});
