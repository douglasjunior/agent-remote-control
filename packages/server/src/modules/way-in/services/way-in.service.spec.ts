import { Logger } from '@nestjs/common';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import { InMemoryLockedFilesFake } from '../../storage/testing/in-memory-locked-files.fake.js';
import { RecordingWayInPresenter } from '../testing/recording-way-in-presenter.js';
import { wayInServiceOf } from '../testing/way-in.fixture.js';


const TOKEN = 'a-secret/token';
const REMOTE_LINK = 'https://arc.example.com/i/abc#fp=def&token=a-secret%2Ftoken';

describe('WayInService', () => {
  let presenters: RecordingWayInPresenter[];

  const create = (addresses: readonly string[] = [], environment = serverEnvironmentOf(3000)) => {
    presenters = [new RecordingWayInPresenter(), new RecordingWayInPresenter()];
    const accessToken = new AccessTokenService(dataDirectoryAt('/unused'), new InMemoryLockedFilesFake(), new RuntimeSettingsService());
    return wayInServiceOf({ accessToken, environment, presenters, addresses });
  };
  const presented = () => presenters[0].presented;

  beforeEach(() => {
    rs.stubEnv('WEB_ACCESS_TOKEN', TOKEN);
    rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
  });

  it('should announce the URLs of the web app\'s dev server, with the token, to every presenter', async () => {
    const service = create(['192.168.1.20', '10.0.0.5']);

    await service.announce();
    await service.setRemoteLink(REMOTE_LINK);

    const expected = {
      port: 3000,
      token: TOKEN,
      localUrl: 'http://localhost:5173/#token=a-secret%2Ftoken',
      lanUrls: ['http://192.168.1.20:5173/#token=a-secret%2Ftoken', 'http://10.0.0.5:5173/#token=a-secret%2Ftoken'],
      remoteLink: REMOTE_LINK,
    };
    expect(presenters[0].presented).toEqual([{ ...expected, remoteLink: null }, expected]);
    expect(presenters[1].presented).toEqual([{ ...expected, remoteLink: null }, expected]);
  });

  it('should use the server port when the server serves the web app', async () => {
    const service = create(['10.0.0.5'], serverEnvironmentOf(4000, '/app/web'));

    await service.setRemoteLink(null);
    await service.announce();

    expect(presented()[0]).toMatchObject({ localUrl: 'http://localhost:4000/#token=a-secret%2Ftoken', lanUrls: ['http://10.0.0.5:4000/#token=a-secret%2Ftoken'] });
  });

  it('should leave the LAN URLs out while the server listens on loopback only or the machine has no LAN address', async () => {
    const loopback = create(['10.0.0.5'], serverEnvironmentOf(4000, '/app/web', true, '127.0.0.1'));
    await loopback.setRemoteLink(null);
    await loopback.announce();
    expect(presented()[0].lanUrls).toEqual([]);

    const offline = create();
    await offline.setRemoteLink(null);
    await offline.announce();
    expect(presented()[0].lanUrls).toEqual([]);
  });

  it('should announce again when the link changes and not for the same link', async () => {
    const service = create();
    await service.announce();

    await service.setRemoteLink(null);
    await service.setRemoteLink(REMOTE_LINK);
    await service.setRemoteLink(REMOTE_LINK);
    await service.setRemoteLink('https://arc.example.com/i/other#fp=def&token=t');
    await service.setRemoteLink(null);

    expect(presented().map(wayIn => wayIn.remoteLink)).toEqual([null, REMOTE_LINK, 'https://arc.example.com/i/other#fp=def&token=t', null]);
  });

  it('should announce nothing until ready, then the link recorded before it, once', async () => {
    const service = create();

    await service.setRemoteLink(null);
    await service.setRemoteLink(REMOTE_LINK);
    expect(presented()).toHaveLength(0);
    await service.announce();
    await service.announce();

    expect(presented()).toHaveLength(1);
    expect(presented()[0].remoteLink).toBe(REMOTE_LINK);
  });

  it('should announce as soon as the server listens, before remote access reports its link', async () => {
    const service = create();

    await service.announce();
    expect(presented()).toHaveLength(1);
    expect(presented()[0].remoteLink).toBeNull();
    await service.setRemoteLink(REMOTE_LINK);

    expect(presented()).toHaveLength(2);
  });

  it('should stay silent when the web channel is off', async () => {
    const service = create([], serverEnvironmentOf(3000, undefined, false));

    await service.setRemoteLink(REMOTE_LINK);
    await service.announce();

    expect(presented()).toHaveLength(0);
  });

  it('should never write the token or the link to the logger', async () => {
    const service = create();

    await service.setRemoteLink(REMOTE_LINK);
    await service.announce();

    expect(Logger.prototype.log).not.toHaveBeenCalled();
  });
});
