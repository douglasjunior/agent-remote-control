import type { DesktopStartupState } from '@agent-remote-control/protocol/desktop-api';

import { StartupScreen } from './startup-screen.js';


function create() {
  const published: DesktopStartupState[] = [];
  const calls: string[] = [];
  const screen = new StartupScreen({
    publish: state => published.push(state),
    showWindow: async () => {
      calls.push('window');
    },
    quit: () => calls.push('quit'),
  });
  return { screen, published, calls };
}

describe('StartupScreen', () => {
  it('should publish a waiting state without bringing the window forward', async () => {
    const { screen, published, calls } = create();

    await screen.show({ kind: 'starting' });

    expect(published).toEqual([{ kind: 'starting' }]);
    expect(calls).toEqual([]);
  });

  it('should bring the window forward for a question or an error', async () => {
    const { screen, calls } = create();

    await screen.show({ kind: 'missing-folder', folder: '/p' });
    await screen.show({ kind: 'error', lines: [] });

    expect(calls).toEqual(['window', 'window']);
  });

  it('should resolve a question with the action the person presses, once', async () => {
    const { screen, published } = create();
    const answer = screen.ask({ kind: 'choose-folder', suggested: '/p' });
    await rs.waitFor(() => expect(published).toHaveLength(1));

    screen.handleAction('choose-folder');
    screen.handleAction('use-suggested');

    await expect(answer).resolves.toBe('choose-folder');
  });

  it('should quit on request and drop anything that is not an action', async () => {
    const { screen, calls } = create();
    let settled = false;
    void screen.ask({ kind: 'error', lines: [] }).then(() => (settled = true));
    await rs.waitFor(() => expect(calls).toEqual(['window']));

    screen.handleAction('quit');
    screen.handleAction('rm -rf');
    screen.handleAction(undefined);

    expect(calls).toEqual(['window', 'quit']);
    expect(settled).toBe(false);
  });

  it('should ignore an action nobody asked for', () => {
    const { screen, calls } = create();

    screen.handleAction('try-again');

    expect(calls).toEqual([]);
  });

  it('should tell the renderer to move on and forget an unanswered question when the server runs', async () => {
    const { screen, published } = create();
    void screen.ask({ kind: 'error', lines: [] });
    await rs.waitFor(() => expect(published).toHaveLength(1));

    screen.hide();
    screen.handleAction('try-again');

    expect(published.at(-1)).toEqual({ kind: 'ready' });
  });
});
