import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import { InMemoryLockedFilesFake } from '../../storage/testing/in-memory-locked-files.fake.js';

import { WayInLinksService } from './way-in-links.service.js';


describe('WayInLinksService', () => {
  let addresses: string[];

  const create = (environment = serverEnvironmentOf(3000)) => {
    const accessToken = new AccessTokenService(dataDirectoryAt('/unused'), new InMemoryLockedFilesFake(), new RuntimeSettingsService());
    return new WayInLinksService(accessToken, environment, { addresses: () => addresses });
  };

  beforeEach(() => {
    rs.stubEnv('WEB_ACCESS_TOKEN', 'a-secret/token');
    addresses = ['192.168.1.20', '10.0.0.5'];
  });

  afterEach(() => {
    rs.unstubAllEnvs();
  });

  it('should point at the web app\'s dev server, with the token, while the server serves no web app', () => {
    const links = create();

    expect(links.localUrl()).toBe('http://localhost:5173/#token=a-secret%2Ftoken');
    expect(links.lanUrls()).toEqual(['http://192.168.1.20:5173/#token=a-secret%2Ftoken', 'http://10.0.0.5:5173/#token=a-secret%2Ftoken']);
  });

  it('should point at the server\'s own port when it serves the web app', () => {
    const links = create(serverEnvironmentOf(4000, '/app/web'));

    expect(links.localUrl()).toBe('http://localhost:4000/#token=a-secret%2Ftoken');
    expect(links.lanUrls()).toEqual(['http://192.168.1.20:4000/#token=a-secret%2Ftoken', 'http://10.0.0.5:4000/#token=a-secret%2Ftoken']);
  });

  it('should have no LAN URLs while the server listens on loopback only', () => {
    expect(create(serverEnvironmentOf(4000, '/app/web', true, '127.0.0.1')).lanUrls()).toBeNull();
  });

  it('should follow the addresses of the machine at each call, none included', () => {
    const links = create();

    addresses = [];
    expect(links.lanUrls()).toEqual([]);
    addresses = ['172.16.0.9'];
    expect(links.lanUrls()).toEqual(['http://172.16.0.9:5173/#token=a-secret%2Ftoken']);
  });
});
