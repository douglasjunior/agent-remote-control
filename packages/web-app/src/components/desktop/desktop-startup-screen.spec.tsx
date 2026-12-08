import type { DesktopStartupAction } from '@agent-remote-control/protocol/desktop-api';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DesktopStartupScreen, SLOW_START_MS, type StartupScreenState } from './desktop-startup-screen.js';


function show(state: StartupScreenState, connecting = false) {
  const actions: DesktopStartupAction[] = [];
  render(<DesktopStartupScreen state={state} connecting={connecting} onAction={action => actions.push(action)} />);
  return actions;
}

describe('DesktopStartupScreen', () => {
  it('should say the server is starting, as a status', () => {
    show({ kind: 'starting' });

    expect(screen.getByRole('status')).toHaveTextContent('Starting ARC');
    expect(screen.getByRole('status')).toHaveTextContent('Starting the server…');
  });

  it('should say why the start takes long once it does', () => {
    rs.useFakeTimers();
    try {
      show({ kind: 'starting' });
      act(() => rs.advanceTimersByTime(SLOW_START_MS - 1));
      expect(screen.queryByText(/can take a minute or two/)).not.toBeInTheDocument();

      act(() => rs.advanceTimersByTime(1));

      expect(screen.getByRole('status')).toHaveTextContent('The first start after installing or updating can take a minute or two while the system checks ARC\'s files.');
    } finally {
      rs.useRealTimers();
    }
  });

  it('should say the page is connecting once the server runs', () => {
    show({ kind: 'starting' }, true);

    expect(screen.getByRole('status')).toHaveTextContent('Connecting…');
  });

  it('should show the note of the main process as the step', () => {
    show({ kind: 'starting', note: 'restarting' }, true);

    expect(screen.getByRole('status')).toHaveTextContent('Restarting…');
  });

  it('should ask where to keep the projects and report the answer', async () => {
    const actions = show({ kind: 'choose-folder', suggested: '/home/ana/ARC Projects' });

    expect(screen.getByRole('heading', { name: 'Where should ARC keep your projects?' })).toBeInTheDocument();
    expect(screen.getByText('/home/ana/ARC Projects')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use this folder' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Use this folder' }));
    await userEvent.click(screen.getByRole('button', { name: 'Choose another folder…' }));

    expect(actions).toEqual(['use-suggested', 'choose-folder']);
  });

  it('should explain in words why a folder cannot be used', () => {
    show({ kind: 'choose-folder', suggested: '/p', problem: 'systemFolder' });

    expect(screen.getByRole('alert')).toHaveTextContent('This is a system folder. Choose a folder of your own, such as one inside your home folder.');
  });

  it('should say why the server starts again after a crash', () => {
    show({ kind: 'starting', note: 'stopped' }, false);

    expect(screen.getByRole('status')).toHaveTextContent('ARC stopped unexpectedly. Restarting…');
  });

  it('should offer the recovery actions when the projects folder is missing', async () => {
    const actions = show({ kind: 'missing-folder', folder: '/mnt/drive/p' });

    expect(screen.getByRole('heading', { name: 'Your projects folder is missing' })).toBeInTheDocument();
    expect(screen.getByText('/mnt/drive/p')).toBeInTheDocument();
    for (const name of ['Try again', 'Choose another folder…', 'Open the log folder', 'Quit']) {
      await userEvent.click(screen.getByRole('button', { name }));
    }

    expect(actions).toEqual(['try-again', 'choose-folder', 'open-logs', 'quit']);
  });

  it('should show the last output of a server that cannot start, with the recovery actions', () => {
    show({ kind: 'error', lines: ['first', 'second'] });

    expect(screen.getByRole('heading', { name: 'ARC could not start' })).toBeInTheDocument();
    expect(screen.getByLabelText('Server output')).toHaveTextContent(/first\s+second/);
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus();
  });

  it('should leave out the output block when the server printed nothing', () => {
    show({ kind: 'error', lines: [] });

    expect(screen.queryByLabelText('Server output')).not.toBeInTheDocument();
  });
});
