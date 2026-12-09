import { MacMicrophonePermission } from './mac-microphone-permission.adapter.js';
import type { ISystemPreferencesMicrophone, SystemMicrophoneStatus } from './system-microphone-status.util.js';


function macOn(status: SystemMicrophoneStatus, answer = true) {
  const asked: number[] = [];
  const opened: string[] = [];
  const system: ISystemPreferencesMicrophone = {
    status: () => status,
    ask: async () => {
      asked.push(1);
      return answer;
    },
  };
  return { permission: new MacMicrophonePermission(system, address => opened.push(address)), asked, opened };
}

describe('MacMicrophonePermission', () => {
  it.each([
    ['granted', 'granted', true],
    ['denied', 'denied', false],
    ['restricted', 'denied', false],
    ['unknown', 'unrestricted', true],
  ] as const)('should read %s as %s and answer the page without asking', async (status, current, allowed) => {
    const { permission, asked } = macOn(status);

    expect(permission.current()).toBe(current);
    await expect(permission.allow()).resolves.toBe(allowed);
    expect(asked).toEqual([]);
  });

  it.each([true, false])('should ask macOS while nothing is decided, and follow the answer (%s)', async (answer) => {
    const { permission, asked } = macOn('not-determined', answer);

    expect(permission.current()).toBe('not-determined');
    await expect(permission.allow()).resolves.toBe(answer);
    expect(asked).toHaveLength(1);
  });

  it('should open the microphone pane of System Settings', () => {
    const { permission, opened } = macOn('denied');

    permission.openSettings();

    expect(permission.system).toBe('macos');
    expect(opened).toEqual(['x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone']);
  });
});
