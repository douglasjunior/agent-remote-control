import type { SpeechSetupState } from '@agent-remote-control/protocol/speech';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { audioInput, FakeMediaDevices } from '../../test/fake-media-devices.js';
import { type AppHarness, openConversation } from '../../test/render-app.js';


class RecorderStub {
  static isTypeSupported = () => true;
  state = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = 'recording';
  }

  stop() {
    this.state = 'inactive';
    this.onstop?.();
  }
}

const MODELS = [
  { name: 'small', bytes: 487_601_967, recommended: true },
  { name: 'medium', bytes: 1_533_763_059, recommended: false },
];

const MISSING: SpeechSetupState = {
  state: 'missing',
  parts: [{ part: 'tools', bytes: 10_000_000, available: true }, { part: 'model', bytes: 487_601_967, available: true }],
  bytes: 497_601_967,
};

describe('the microphone and speech recognition', () => {
  let media: FakeMediaDevices;
  let app: AppHarness;

  const speak = (setup: SpeechSetupState, platform = 'linux') => act(() => app.connection.emitEvent({
    type: 'speech.status',
    setup,
    model: 'small',
    models: MODELS,
    device: null,
    unusableGpu: null,
    cuda: { state: 'unavailable', bytes: 0 },
    platform,
  }));
  const dialog = () => screen.getByRole('dialog');

  beforeEach(() => {
    rs.stubGlobal('MediaRecorder', RecorderStub);
    media = new FakeMediaDevices();
    media.devices = [audioInput('a', 'Headset')];
    media.install();
    app = openConversation();
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'MediaRecorder');
    FakeMediaDevices.uninstall();
  });

  it('should keep the microphone unavailable before the host says anything about speech recognition', () => {
    expect(screen.getByRole('button', { name: 'Record audio' })).toBeDisabled();
  });

  it('should record at once when speech recognition is ready', async () => {
    const user = userEvent.setup();
    speak({ state: 'ready' });

    await user.click(screen.getByRole('button', { name: 'Record audio' }));

    expect(await screen.findByRole('status', { name: 'Recording' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['turned off', { state: 'disabled' } as const, /speech recognition is turned off\. Turn it on in Settings › Speech\./],
    ['not offered for this system', { state: 'missing', parts: [{ part: 'tools', bytes: 0, available: false }], bytes: 0 } as const, /there is no speech recognition to download for this system yet\. Settings › Speech says how to add it\./],
  ])('should say why there is no voice message when speech recognition is %s, without recording', async (_name, setup, text) => {
    const user = userEvent.setup();
    speak(setup);

    await user.click(screen.getByRole('button', { name: 'Record audio' }));

    expect(within(dialog()).getByText('Voice messages need speech recognition')).toBeInTheDocument();
    expect(within(dialog()).getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Recording' })).not.toBeInTheDocument();
    expect(media.getUserMedia).not.toHaveBeenCalled();

    const conversation = app.router.state.location.pathname;
    await user.click(within(dialog()).getByRole('button', { name: 'Open Settings' }));

    expect(app.router.state.location.pathname).toBe('/settings/speech');
    expect(screen.queryByRole('dialog', { name: 'Voice messages need speech recognition' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close settings' }));
    expect(app.router.state.location.pathname).toBe(conversation);
  });

  it('should close the explanation without recording', async () => {
    const user = userEvent.setup();
    speak({ state: 'disabled' });
    await user.click(screen.getByRole('button', { name: 'Record audio' }));

    await user.click(within(dialog()).getByRole('button', { name: 'Not now' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Recording' })).not.toBeInTheDocument();
  });

  it('should ask to install first, naming the size, and install on "Install"', async () => {
    const user = userEvent.setup();
    speak(MISSING);

    await user.click(screen.getByRole('button', { name: 'Record audio' }));

    expect(within(dialog()).getByText(/To understand your voice, ARC downloads speech recognition to this computer once \(about 500 MB\)\. Install now\?/)).toBeInTheDocument();
    await user.click(within(dialog()).getByRole('button', { name: 'Install' }));

    expect(app.connection.sent).toContainEqual({ type: 'speech.install' });
    expect(screen.queryByRole('status', { name: 'Recording' })).not.toBeInTheDocument();
  });

  it('should show the progress, then close and start recording once it is ready', async () => {
    const user = userEvent.setup();
    speak(MISSING);
    await user.click(screen.getByRole('button', { name: 'Record audio' }));

    speak({ state: 'installing', part: 'model', progress: 0.42 });

    expect(within(dialog()).getByText('Downloading the speech model')).toBeInTheDocument();
    expect(within(dialog()).getByText('42%')).toBeInTheDocument();

    speak({ state: 'ready' });

    expect(await screen.findByRole('status', { name: 'Recording' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should close without recording on "Not now", since an audio without its text reaches no agent', async () => {
    const user = userEvent.setup();
    speak(MISSING);
    await user.click(screen.getByRole('button', { name: 'Record audio' }));

    await user.click(within(dialog()).getByRole('button', { name: 'Not now' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Recording' })).not.toBeInTheDocument();
    expect(media.getUserMedia).not.toHaveBeenCalled();
  });

  it('should say the Mac is being prepared while the warm-up transcription runs', async () => {
    const user = userEvent.setup();
    speak(MISSING, 'darwin');
    await user.click(screen.getByRole('button', { name: 'Record audio' }));

    speak({ state: 'installing', part: 'warmup', progress: 1 }, 'darwin');

    expect(within(dialog()).getByText('Preparing speech recognition for this Mac')).toBeInTheDocument();
  });

  it('should keep installing behind a closed dialog, with a ring on the microphone that reopens it with "Cancel"', async () => {
    const user = userEvent.setup();
    speak(MISSING);
    await user.click(screen.getByRole('button', { name: 'Record audio' }));
    speak({ state: 'installing', part: 'tools', progress: 0.25 });

    await user.click(within(dialog()).getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Installing speech recognition' })).toHaveAttribute('aria-valuenow', '25');
    expect(app.connection.sent).not.toContainEqual({ type: 'speech.cancel' });

    speak({ state: 'ready' });
    expect(screen.queryByRole('status', { name: 'Recording' })).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar', { name: 'Installing speech recognition' })).not.toBeInTheDocument();

    speak({ state: 'installing', part: 'tools', progress: 0.5 });
    await user.click(screen.getByRole('button', { name: 'Record audio' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }));

    expect(app.connection.sent).toContainEqual({ type: 'speech.cancel' });
  });

  it('should say what failed in plain words and install again on "Try again"', async () => {
    const user = userEvent.setup();
    speak({ state: 'failed', reason: 'There is not enough free disk space: about 600 MB are needed.' });

    await user.click(screen.getByRole('button', { name: 'Record audio' }));

    expect(within(dialog()).getByRole('alert')).toHaveTextContent('There is not enough free disk space: about 600 MB are needed.');
    await user.click(within(dialog()).getByRole('button', { name: 'Try again' }));

    expect(app.connection.sent).toContainEqual({ type: 'speech.install' });
  });

  it('should say so in the open dialog when speech recognition is turned off meanwhile, without recording', async () => {
    const user = userEvent.setup();
    speak(MISSING);
    await user.click(screen.getByRole('button', { name: 'Record audio' }));

    speak({ state: 'disabled' });

    expect(within(dialog()).getByText('Voice messages need speech recognition')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Recording' })).not.toBeInTheDocument();
  });
});
