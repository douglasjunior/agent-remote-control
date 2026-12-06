import { claimSingleInstance, ISingleInstanceHost } from './single-instance.js';


function create(lock: boolean) {
  const calls: string[] = [];
  let second: () => void = () => undefined;
  const host: ISingleInstanceHost = {
    requestSingleInstanceLock: () => lock,
    quit: () => calls.push('quit'),
    onSecondInstance: (listener) => {
      second = listener;
    },
  };
  const claimed = claimSingleInstance(host, () => calls.push('show'));
  return { calls, claimed, secondLaunch: () => second() };
}

describe('claimSingleInstance', () => {
  it('should show the window again when a second launch happens', () => {
    const { calls, claimed, secondLaunch } = create(true);

    secondLaunch();

    expect(claimed).toBe(true);
    expect(calls).toEqual(['show']);
  });

  it('should quit a launch that does not get the lock', () => {
    const { calls, claimed, secondLaunch } = create(false);

    secondLaunch();

    expect(claimed).toBe(false);
    expect(calls).toEqual(['quit']);
  });
});
