import { deriveInstanceId } from '@agent-remote-control/protocol/remote-link';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { createNodeLockedFiles } from '../../storage/testing/node-locked-files.js';

import { RemoteIdentityService } from './remote-identity.service.js';
import { RemoteLinkService } from './remote-link.service.js';


const LONG_TOKEN = 'a'.repeat(32);

describe('RemoteLinkService', () => {
  let dataDir: string;
  let settings: StubRuntimeSettings;
  let identity: RemoteIdentityService;
  let link: RemoteLinkService;

  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), 'remote-link-'));
    settings = new StubRuntimeSettings({ REMOTE_ENABLED: true, REMOTE_URL: 'https://arc.example.com' });
    const files = createNodeLockedFiles();
    identity = new RemoteIdentityService(dataDirectoryAt(dataDir), files, settings);
    link = new RemoteLinkService(identity, new AccessTokenService(dataDirectoryAt(dataDir), files, new RuntimeSettingsService()));
    rs.stubEnv('WEB_ACCESS_TOKEN', LONG_TOKEN);
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rmSync(dataDir, { recursive: true, force: true });
  });

  it('should build the link of this host with its fingerprint and the access token in the fragment', async () => {
    const { fingerprint } = await identity.identity();

    expect(await link.current()).toBe(`https://arc.example.com/i/${deriveInstanceId(fingerprint)}#fp=${fingerprint}&token=${LONG_TOKEN}`);
  });

  it('should have no link while remote access is off', async () => {
    settings.set('REMOTE_ENABLED', false);

    expect(await link.current()).toBeNull();
  });

  it('should have no link without a trusted signaling server', async () => {
    settings.set('REMOTE_URL', 'http://arc.example.com');

    expect(await link.current()).toBeNull();
  });

  it('should have no link when the access token is too short for the Internet', async () => {
    rs.stubEnv('WEB_ACCESS_TOKEN', 'short');

    expect(await link.current()).toBeNull();
  });
});
