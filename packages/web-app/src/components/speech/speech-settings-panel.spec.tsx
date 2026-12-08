import type { SpeechCuda, SpeechDevice, SpeechSetupState } from '@agent-remote-control/protocol/speech';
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
  const speak = (
    setup: SpeechSetupState,
    host: { device?: SpeechDevice; unusableGpu?: string; cuda?: SpeechCuda; platform?: string } = {},
  ) => act(() => app.connection.emitEvent({
    type: 'speech.status',
    setup,
    model: 'small',
    models: MODELS,
    device: host.device ?? null,
    unusableGpu: host.unusableGpu ?? null,
    cuda: host.cuda ?? { state: 'unavailable', bytes: 0 },
    platform: host.platform ?? 'linux',
  }));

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
    speak(
      { state: 'missing', parts: [{ part: 'tools', bytes: 0, available: false }, { part: 'model', bytes: 0, available: false }], bytes: 0 },
      { platform: 'darwin' },
    );

    expect(screen.getByText(/not offered for this system yet/)).toBeInTheDocument();
    expect(screen.getByText(/brew install whisper-cpp ffmpeg/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument();
    expect(screen.queryByText('Model')).not.toBeInTheDocument();
  });

  it('should tell other systems to install the tools or set their paths', () => {
    speak({ state: 'missing', parts: [{ part: 'tools', bytes: 0, available: false }], bytes: 0 }, { platform: 'linux' });

    expect(screen.getByText(/install whisper-cli and ffmpeg on the host/)).toBeInTheDocument();
    expect(screen.getByText(/STT_WHISPER_BIN and STT_FFMPEG_BIN/)).toBeInTheDocument();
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

  it('should name the step that tests speech recognition, for a Mac and for any other system', () => {
    speak({ state: 'installing', part: 'warmup', progress: 1 }, { platform: 'darwin' });
    expect(screen.getAllByText('Preparing speech recognition for this Mac').length).toBeGreaterThan(0);

    speak({ state: 'installing', part: 'warmup', progress: 1 });
    expect(screen.getAllByText('Testing speech recognition').length).toBeGreaterThan(0);
  });

  it('should say which device recognition runs on, and which GPU it gave up on', () => {
    speak({ state: 'ready' }, { device: { kind: 'vulkan', name: 'AMD Radeon RX 6600' }, unusableGpu: 'Intel UHD Graphics' });

    expect(screen.getByText('Runs on the GPU, AMD Radeon RX 6600 (Vulkan).')).toBeInTheDocument();
    expect(screen.getByText('Intel UHD Graphics did not work, so speech recognition runs on the CPU until its driver changes.')).toBeInTheDocument();
  });

  it('should offer the NVIDIA GPU files with their size, and install them', async () => {
    const user = userEvent.setup();
    speak({ state: 'ready' }, { device: { kind: 'cpu' }, cuda: { state: 'offered', bytes: 600_000_000 } });

    await user.click(screen.getByRole('button', { name: 'Use the NVIDIA GPU (download about 600 MB)' }));

    expect(app.connection.sent).toContainEqual({ type: 'speech.install', cuda: true });
  });

  it('should not offer the NVIDIA GPU files once they are installed', () => {
    speak({ state: 'ready' }, { device: { kind: 'cuda', name: 'NVIDIA GeForce RTX 3060' }, cuda: { state: 'installed', bytes: 0 } });

    expect(screen.queryByRole('button', { name: /Use the NVIDIA GPU/ })).not.toBeInTheDocument();
    expect(screen.getByText('Runs on the NVIDIA GPU, NVIDIA GeForce RTX 3060.')).toBeInTheDocument();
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
    await user.click(await screen.findByRole('option', { name: 'small (about 490 MB)' }));
    expect(app.connection.sent.filter(sent => sent.type === 'speech.install')).toEqual([]);

    await user.click(screen.getByRole('combobox', { name: 'Model' }));
    await user.click(await screen.findByRole('option', { name: 'base (about 150 MB)' }));

    expect(app.connection.sent).toContainEqual({ type: 'speech.install', model: 'base' });
    expect(within(screen.getByRole('combobox', { name: 'Model' })).queryByText('Choose a model')).not.toBeInTheDocument();
  });
});
