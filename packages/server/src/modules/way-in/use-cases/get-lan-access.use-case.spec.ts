import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import { InMemoryLockedFilesFake } from '../../storage/testing/in-memory-locked-files.fake.js';
import { wayInLinksOf } from '../testing/way-in.fixture.js';

import { GetLanAccessUseCase } from './get-lan-access.use-case.js';


describe('GetLanAccessUseCase', () => {
  const create = (host: string, addresses: readonly string[] = ['192.168.1.20', '10.0.0.5']) => {
    const accessToken = new AccessTokenService(dataDirectoryAt('/unused'), new InMemoryLockedFilesFake(), new RuntimeSettingsService());
    return new GetLanAccessUseCase(wayInLinksOf({ accessToken, environment: serverEnvironmentOf(3000, '/app/web', true, host), addresses }));
  };

  beforeEach(() => {
    rs.stubEnv('WEB_ACCESS_TOKEN', 'secret');
  });

  afterEach(() => {
    rs.unstubAllEnvs();
  });

  it('should give a page on the server\'s machine one link per LAN address while the server listens on every interface', () => {
    expect(create('0.0.0.0').execute({ onServerMachine: true })).toEqual({
      state: 'network',
      links: ['http://192.168.1.20:3000/#token=secret', 'http://10.0.0.5:3000/#token=secret'],
    });
  });

  it('should tell a page on the server\'s machine that no LAN address was found', () => {
    expect(create('0.0.0.0', []).execute({ onServerMachine: true })).toEqual({ state: 'network', links: [] });
  });

  it('should tell a page on the server\'s machine that the server listens on loopback only', () => {
    expect(create('127.0.0.1').execute({ onServerMachine: true })).toEqual({ state: 'loopback' });
  });

  it.each(['0.0.0.0', '127.0.0.1'])('should withhold everything from a page on another device (HOST %s)', (host) => {
    expect(create(host).execute({ onServerMachine: false })).toEqual({ state: 'withheld' });
  });
});
