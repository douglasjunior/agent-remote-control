import { type ISystemMicrophone, MicrophoneAccess, type MicrophoneStatus } from './microphone-access.js';


function systemWith(status: MicrophoneStatus, answer = true): ISystemMicrophone & { asked: number } {
  const system = {
    asked: 0,
    status: () => status,
    ask: async () => {
      system.asked++;
      return answer;
    },
  };
  return system;
}

function accessOn(platform: NodeJS.Platform, system: ISystemMicrophone) {
  const opened: string[] = [];
  return { access: new MicrophoneAccess(platform, system, address => opened.push(address)), opened };
}

describe('MicrophoneAccess', () => {
  it.each([
    ['granted', 'granted', true],
    ['unknown', 'unrestricted', true],
    ['denied', 'denied', false],
    ['restricted', 'denied', false],
  ] as const)('should report a %s permission of macOS and Windows as %s, and allow the page by it', async (status, state, allowed) => {
    for (const platform of ['darwin', 'win32'] as const) {
      const system = systemWith(status);
      const { access } = accessOn(platform, system);

      expect(access.current()).toBe(state);
      await expect(access.allow()).resolves.toBe(allowed);
      expect(system.asked).toBe(0);
    }
  });

  it.each([true, false])('should ask macOS while nothing is decided, and follow the answer (%s)', async (answer) => {
    const system = systemWith('not-determined', answer);
    const { access } = accessOn('darwin', system);

    expect(access.current()).toBe('not-determined');
    await expect(access.allow()).resolves.toBe(answer);
    expect(system.asked).toBe(1);
  });

  it('should leave an undecided permission to Windows, which asks when the recording starts', async () => {
    const system = systemWith('not-determined');
    const { access } = accessOn('win32', system);

    await expect(access.allow()).resolves.toBe(true);
    expect(system.asked).toBe(0);
  });

  it('should leave the question to the page on Linux, which has no system permission', async () => {
    const system = systemWith('denied');
    const { access, opened } = accessOn('linux', system);

    expect(access.current()).toBe('unrestricted');
    await expect(access.allow()).resolves.toBe(true);
    access.openSettings();
    expect(opened).toEqual([]);
  });

  it.each([
    ['darwin', 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone'],
    ['win32', 'ms-settings:privacy-microphone'],
  ] as const)('should open the microphone privacy settings of %s', (platform, address) => {
    const { access, opened } = accessOn(platform, systemWith('denied'));

    access.openSettings();

    expect(opened).toEqual([address]);
  });
});
