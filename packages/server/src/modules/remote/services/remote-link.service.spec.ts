import { deriveInstanceId } from '@agent-remote-control/protocol/remote-link';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { createNodeLockedFiles } from '../../storage/testing/node-locked-files.js';
import { WayInService } from '../../way-in/services/way-in.service.js';
import { lanAddressAt } from '../../way-in/testing/fixed-lan-address.js';
import { RecordingWayInPresenter } from '../../way-in/testing/recording-way-in-presenter.js';

import { RemoteIdentityService } from './remote-identity.service.js';
import { RemoteLinkService } from './remote-link.service.js';


const LONG_TOKEN = 'a'.repeat(32);

describe('RemoteLinkService', () => {
  let dataDir: string;
  let settings: StubRuntimeSettings;
  let identity: RemoteIdentityService;
  let presenter: RecordingWayInPresenter;
  let link: RemoteLinkService;

  beforeEach(async () => {
    rs.stubEnv('WEB_ACCESS_TOKEN', LONG_TOKEN);
    dataDir = mkdtempSync(join(tmpdir(), 'remote-link-'));
    settings = new StubRuntimeSettings({ REMOTE_ENABLED: true, REMOTE_URL: 'https://arc.example.com' });
    const files = createNodeLockedFiles();
    identity = new RemoteIdentityService(dataDirectoryAt(dataDir), files, settings);
    const accessToken = new AccessTokenService(dataDirectoryAt(dataDir), files, new RuntimeSettingsService());
    presenter = new RecordingWayInPresenter();
    const wayIn = new WayInService(accessToken, serverEnvironmentOf(3000), lanAddressAt(null), [presenter]);
    await wayIn.announce();
    link = new RemoteLinkService(identity, accessToken, wayIn);
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rmSync(dataDir, { recursive: true, force: true });
  });

  describe('resolve', () => {
    it('should build the link of this host with its fingerprint and the access token in the fragment', async () => {
      const resolution = await link.resolve();
      const { fingerprint } = await identity.identity();

      expect(resolution).toEqual({
        state: 'on',
        baseUrl: 'https://arc.example.com',
        identity: await identity.identity(),
        link: `https://arc.example.com/i/${deriveInstanceId(fingerprint)}#fp=${fingerprint}&token=${LONG_TOKEN}`,
      });
    });

    it('should be off without a problem while remote access is disabled', async () => {
      settings.set('REMOTE_ENABLED', false);

      expect(await link.resolve()).toEqual({ state: 'off', problem: null });
    });

    it('should be off with a problem without a trusted signaling server', async () => {
      settings.set('REMOTE_URL', 'http://arc.example.com');

      expect(await link.resolve()).toEqual({ state: 'off', problem: expect.stringContaining('REMOTE_URL must hold the HTTPS URL') });
    });

    it('should be off with a problem when the access token is too short for the Internet', async () => {
      rs.stubEnv('WEB_ACCESS_TOKEN', 'short');

      expect(await link.resolve()).toEqual({ state: 'off', problem: expect.stringContaining('at least 32 characters') });
    });
  });

  describe('publish', () => {
    it('should have no current link until the transport publishes one', () => {
      expect(link.current()).toBeNull();
    });

    it('should hold the published link, tell the listeners once per change and announce it to the way in', async () => {
      const heard: (string | null)[] = [];
      link.onChange(value => heard.push(value));

      await link.publish('https://arc.example.com/i/a');
      await link.publish('https://arc.example.com/i/a');
      await link.publish(null);

      expect(link.current()).toBeNull();
      expect(heard).toEqual(['https://arc.example.com/i/a', null]);
      expect(presenter.presented.map(wayIn => wayIn.remoteLink)).toEqual([null, 'https://arc.example.com/i/a', null]);
    });

    it('should stop telling a listener that unsubscribed', async () => {
      const heard: (string | null)[] = [];
      link.onChange(value => heard.push(value))();

      await link.publish('https://arc.example.com/i/a');

      expect(heard).toEqual([]);
    });
  });
});
