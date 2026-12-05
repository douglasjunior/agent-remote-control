import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubAgentConfigurationPort } from '../../orchestrator/testing/stub-agent-configuration.port.js';
import { SpeechCatalogService } from '../../speech-to-text/services/speech-catalog.service.js';
import { type SpeechDeviceHarness, speechDevicesOf } from '../../speech-to-text/testing/speech-device.fixture.js';
import { StubSpeechSetup } from '../../speech-to-text/testing/stub-speech-setup.js';
import { WHISPER_OUTPUT_CUDA } from '../../speech-to-text/testing/whisper-output.fixture.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';
import { createWebSettings } from '../testing/web-settings.fixture.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';
import { WebSpeechService } from './web-speech.service.js';


describe('WebSpeechService', () => {
  let setup: StubSpeechSetup;
  let registry: WebConnectionRegistryService;
  let settings: ReturnType<typeof createWebSettings>;
  let requester: FakeClientConnection;
  let other: FakeClientConnection;
  let service: WebSpeechService;
  let devices: SpeechDeviceHarness;

  beforeEach(() => {
    setup = new StubSpeechSetup();
    devices = speechDevicesOf();
    registry = new WebConnectionRegistryService();
    settings = createWebSettings(new StubAgentConfigurationPort(), registry);
    requester = new FakeClientConnection('requester');
    other = new FakeClientConnection('other');
    registry.register(requester);
    registry.register(other);
    service = new WebSpeechService(setup, new SpeechCatalogService(), devices.devices, settings.runtime, settings.service, registry);
    service.onModuleInit();
  });

  it('should describe the setup with the model in use and the offered models, one of them recommended', () => {
    const status = service.status();

    expect(status).toMatchObject({ type: 'speech.status', setup: { state: 'ready' }, model: 'small' });
    expect(status.models.map(model => model.name)).toEqual(['base', 'small', 'medium', 'large-v3-turbo']);
    expect(status.models.filter(model => model.recommended)).toHaveLength(1);
  });

  it('should report the device, the GPU given up on, the CUDA offer and the platform, and recommend a model for the device', async () => {
    await devices.devices.recordRun(WHISPER_OUTPUT_CUDA);
    expect(service.status()).toMatchObject({ device: { kind: 'cuda', name: 'NVIDIA GeForce RTX 3060' } });
    await devices.devices.markGpuUnusable(WHISPER_OUTPUT_CUDA);

    expect(service.status()).toMatchObject({
      device: { kind: 'cpu' },
      unusableGpu: 'NVIDIA GeForce RTX 3060',
      cuda: { state: 'unavailable', bytes: 0 },
      platform: process.platform,
    });
  });

  it('should tell every connection when the setup changes, until the module is destroyed', () => {
    setup.change({ state: 'installing', part: 'model', progress: 0.5 });

    expect(requester.sent).toEqual([expect.objectContaining({ type: 'speech.status', setup: { state: 'installing', part: 'model', progress: 0.5 } })]);
    expect(other.sent).toHaveLength(1);

    service.onModuleDestroy();
    setup.change({ state: 'ready' });
    expect(other.sent).toHaveLength(1);
  });

  it('should install without touching the model when none is named or it is the one in use', async () => {
    await service.install(requester);
    await service.install(requester, 'small');

    expect(setup.calls).toEqual(['install', 'install']);
    expect(setup.installs).toEqual([{ cuda: undefined }, { cuda: undefined }]);
    expect(settings.store.saved).toEqual({});
  });

  it('should ask for the NVIDIA GPU files when the command does', async () => {
    await service.install(requester, undefined, true);

    expect(setup.installs).toEqual([{ cuda: true }]);
  });

  it('should save the model it is asked to install and then install', async () => {
    await service.install(requester, 'medium');

    expect(settings.store.saved).toEqual({ STT_MODEL: 'medium' });
    expect(setup.calls).toEqual(['install']);
  });

  it('should refuse a model that is not offered', async () => {
    await service.install(requester, 'huge');

    expect(requester.sent).toMatchObject([{ type: 'error', message: 'Speech model "huge" is not offered' }]);
    expect(setup.calls).toEqual([]);
  });

  it('should report a model setting that cannot be saved and not install', async () => {
    settings.service.set = async () => ({ ok: false, error: 'STT_MODEL: refused' });

    await service.install(requester, 'medium');

    expect(requester.sent).toMatchObject([{ type: 'error', message: 'STT_MODEL: refused' }]);
    expect(setup.calls).toEqual([]);
  });

  it('should cancel and remove through the setup', async () => {
    service.cancel();
    await service.remove();

    expect(setup.calls).toEqual(['cancel', 'remove']);
  });
});
