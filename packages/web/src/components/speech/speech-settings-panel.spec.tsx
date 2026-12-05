import type { SpeechSetupState } from '@agent-remote-control/protocol/speech';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { type AppHarness, renderApp } from '../../test/render-app.js';


const MODELS = [
  { name: 'base', bytes: 147_951_465, recommended: false },
  { name: 'small', bytes: 487_601_967, recommended: false },
  { name: 'large-v3-turbo', bytes: 1_624_555_275, recommended: true },
];

describe('the Speech section of the settings', () => {
  let app: AppHarness;

  const open = () => {
    app = renderApp('/settings/speech');
    act(() => app.connection.emitEvent({ type: 'settings', settings: [], restart: { pending: [], available: false } }));
  };
  const speak = (setup: SpeechSetupState) => act(() => app.connection.emitEvent({ type: 'speech.status', setup, model: 'small', models: MODELS }));

  beforeEach(open);

  it('should wait for the host to say', () => {
    expect(screen.getByRole('status')).toHaveTextContent('Checking speech recognition…');
  });

  it('should offer to install what is missing, naming the size, and to remove it once ready', async () => {
    const user = userEvent.setup();
    speak({ state: 'missing', parts: [{ part: 'model', bytes: 487_601_967, available: true }], bytes: 487_601_967 });

    expect(screen.getByText('Not installed. ARC downloads it to this computer once (about 490 MB).')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Install' }));
    expect(app.connection.sent).toContainEqual({ type: 'speech.install' });

    speak({ state: 'ready' });
    expect(screen.getByText('Speech recognition is installed on this computer.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(app.connection.sent).toContainEqual({ type: 'speech.remove' });
  });

  it('should say when the tools are not offered for this system yet, with nothing to install', () => {
    speak({ state: 'missing', parts: [{ part: 'tools', bytes: 0, available: false }], bytes: 0 });

    expect(screen.getByText(/not offered for this system yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument();
  });

  it('should show the progress of the setup, with "Cancel"', async () => {
    const user = userEvent.setup();
    speak({ state: 'installing', part: 'encoder', progress: 0.5 });

    expect(screen.getByText('Installing')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getAllByText('Downloading the Apple Neural Engine model').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(app.connection.sent).toContainEqual({ type: 'speech.cancel' });
  });

  it('should show why it failed and try again', async () => {
    const user = userEvent.setup();
    speak({ state: 'failed', reason: 'ARC could not reach the download server.' });

    expect(screen.getByRole('alert')).toHaveTextContent('ARC could not reach the download server.');
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(app.connection.sent).toContainEqual({ type: 'speech.install' });
  });

  it('should say when speech-to-text is off and not let the model change', () => {
    speak({ state: 'disabled' });

    expect(screen.getByText(/turned off/)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Model' })).toBeDisabled();
  });

  it('should list the models with their sizes and the recommended one, and install the one chosen', async () => {
    const user = userEvent.setup();
    speak({ state: 'ready' });

    await user.click(screen.getByRole('combobox', { name: 'Model' }));
    expect(await screen.findByRole('option', { name: 'large-v3-turbo (about 1.6 GB), recommended' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'base (about 150 MB)' })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'small (about 490 MB)' }));
    expect(app.connection.sent.filter(sent => sent.type === 'speech.install')).toEqual([]);

    await user.click(screen.getByRole('combobox', { name: 'Model' }));
    await user.click(await screen.findByRole('option', { name: 'base (about 150 MB)' }));

    expect(app.connection.sent).toContainEqual({ type: 'speech.install', model: 'base' });
    expect(within(screen.getByRole('combobox', { name: 'Model' })).queryByText('Choose a model')).not.toBeInTheDocument();
  });
});
