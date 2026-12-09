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

describe('MicrophoneAccess', () => {
  it.each([
    ['granted', true],
    ['unknown', true],
    ['denied', false],
    ['restricted', false],
  ] as const)('should answer from a %s macOS permission without asking', async (status, expected) => {
    const system = systemWith(status);

    await expect(new MicrophoneAccess('darwin', system).allow()).resolves.toBe(expected);
    expect(system.asked).toBe(0);
  });

  it.each([true, false])('should ask macOS while nothing is decided, and follow the answer (%s)', async (answer) => {
    const system = systemWith('not-determined', answer);

    await expect(new MicrophoneAccess('darwin', system).allow()).resolves.toBe(answer);
    expect(system.asked).toBe(1);
  });

  it.each(['win32', 'linux'] as const)('should leave the question to the page on %s', async (platform) => {
    const system = systemWith('denied');

    await expect(new MicrophoneAccess(platform, system).allow()).resolves.toBe(true);
    expect(system.asked).toBe(0);
  });
});
