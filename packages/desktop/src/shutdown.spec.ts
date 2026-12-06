import { Shutdown } from './shutdown.js';


function create(stop: () => Promise<void>) {
  const calls: string[] = [];
  const shutdown = new Shutdown(async () => {
    calls.push('stop');
    await stop();
  }, () => calls.push('exit'));
  const quit = () => {
    let prevented = false;
    shutdown.handleBeforeQuit({
      preventDefault: () => {
        prevented = true;
      },
    });
    return prevented;
  };
  return { calls, quit };
}

describe('Shutdown', () => {
  it('should prevent the quit, stop the server once and exit after it stopped', async () => {
    let finish!: () => void;
    const { calls, quit } = create(() => new Promise<void>((resolve) => {
      finish = resolve;
    }));

    expect(quit()).toBe(true);
    expect(quit()).toBe(true);
    expect(calls).toEqual(['stop']);

    finish();
    await rs.waitFor(() => expect(calls).toEqual(['stop', 'exit']));
  });

  it('should exit even when stopping the server fails', async () => {
    const { calls, quit } = create(() => Promise.reject(new Error('stuck')));

    quit();

    await rs.waitFor(() => expect(calls).toEqual(['stop', 'exit']));
  });
});
