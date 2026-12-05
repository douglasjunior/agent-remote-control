import { Logger } from '@nestjs/common';
import { toString as qrToString } from 'qrcode';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { InMemoryLockedFilesFake } from '../../storage/testing/in-memory-locked-files.fake.js';
import { lanAddressAt } from '../testing/fixed-lan-address.js';
import { RecordingTerminal } from '../testing/recording-terminal.js';

import { StartupBannerService } from './startup-banner.service.js';


const TOKEN = 'a-secret/token';
const REMOTE_LINK = 'https://arc.example.com/i/abc#fp=def&token=a-secret%2Ftoken';
const ESCAPE = String.fromCharCode(27);

describe('StartupBannerService', () => {
  let terminal: RecordingTerminal;

  const create = async (colors = false, lan: string | null = null, environment = serverEnvironmentOf(3000), announced = true) => {
    terminal = new RecordingTerminal(colors);
    const accessToken = new AccessTokenService(dataDirectoryAt('/unused'), new InMemoryLockedFilesFake());
    const banner = new StartupBannerService(accessToken, environment, lanAddressAt(lan), terminal);
    if (announced) {
      await banner.announce();
    }
    return banner;
  };
  const lines = () => terminal.writes[0].split('\n');

  beforeEach(() => {
    rs.stubEnv('WEB_ACCESS_TOKEN', TOKEN);
    rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
  });

  it('should show the title, the QR code of the remote link, the link and the token, each explained', async () => {
    const banner = await create();

    await banner.show(REMOTE_LINK);

    const qr = (await qrToString(REMOTE_LINK, { type: 'utf8' })).trimEnd();
    const text = terminal.writes[0];
    expect(terminal.writes).toHaveLength(1);
    expect(text.startsWith('\nAgent Remote Control is ready\n\n')).toBe(true);
    expect(text.endsWith('\n\n')).toBe(true);
    const order = [qr, 'Scan the code with your phone camera', REMOTE_LINK, 'Access token:', `\n${TOKEN}\n`].map(part => text.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every(index => index >= 0)).toBe(true);
    expect(lines()).toContain(REMOTE_LINK);
    expect(lines()).toContain(TOKEN);
    expect(text).not.toContain(ESCAPE + '[');
  });

  it('should show the LAN address for the QR and the URL, and localhost for this machine, when remote access is off', async () => {
    const banner = await create(false, '192.168.1.20');

    await banner.show(null);

    const text = terminal.writes[0];
    expect(lines()).toContain('http://192.168.1.20:5173/#token=a-secret%2Ftoken');
    expect(lines()).toContain('http://localhost:5173/#token=a-secret%2Ftoken');
    expect(text).toContain('phone on the same Wi-Fi');
    expect(text).toContain(await qrToString('http://192.168.1.20:5173/#token=a-secret%2Ftoken', { type: 'utf8' }).then(qr => qr.trimEnd()));
    expect(text).not.toContain('phone camera');
  });

  it('should show only localhost when the machine has no LAN address', async () => {
    const banner = await create();

    await banner.show(null);

    expect(lines()).toContain('http://localhost:5173/#token=a-secret%2Ftoken');
    expect(terminal.writes[0]).toContain('Remote access is off, so this code and link work on this machine only');
    expect(lines().filter(line => line.startsWith('http://'))).toHaveLength(1);
  });

  it('should use the server port when the server serves the web app', async () => {
    const banner = await create(false, '10.0.0.5', serverEnvironmentOf(4000, '/app/web'));

    await banner.show(null);

    expect(lines()).toContain('http://10.0.0.5:4000/#token=a-secret%2Ftoken');
    expect(lines()).toContain('http://localhost:4000/#token=a-secret%2Ftoken');
  });

  it('should color the banner when the terminal shows colors', async () => {
    const banner = await create(true);

    await banner.show(REMOTE_LINK);

    const text = terminal.writes[0];
    expect(text).toContain(await qrToString(REMOTE_LINK, { type: 'terminal', small: true }).then(qr => qr.trimEnd()));
    expect(text).toContain(`${ESCAPE}[`);
    expect(text.replaceAll(new RegExp(`${ESCAPE}\\[[0-9;]*m`, 'g'), '')).toContain(`\n${TOKEN}\n`);
  });

  it('should print again when the link changes and not for the same link', async () => {
    const banner = await create();

    await banner.show(null);
    await banner.show(null);
    await banner.show(REMOTE_LINK);
    await banner.show(REMOTE_LINK);
    await banner.show('https://arc.example.com/i/other#fp=def&token=t');
    await banner.show(null);

    expect(terminal.writes).toHaveLength(4);
  });

  it('should print nothing until announced, then the link recorded before it, once', async () => {
    const banner = await create(false, null, serverEnvironmentOf(3000), false);

    await banner.show(null);
    await banner.show(REMOTE_LINK);
    expect(terminal.writes).toHaveLength(0);
    await banner.announce();
    await banner.announce();

    expect(terminal.writes).toHaveLength(1);
    expect(terminal.writes[0]).toContain(REMOTE_LINK);
  });

  it('should print a link that arrives after the announcement right away, once', async () => {
    const banner = await create(false, null, serverEnvironmentOf(3000), false);

    await banner.announce();
    expect(terminal.writes).toHaveLength(0);
    await banner.show(REMOTE_LINK);
    await banner.show(REMOTE_LINK);

    expect(terminal.writes).toHaveLength(1);
    expect(terminal.writes[0]).toContain(REMOTE_LINK);
  });

  it('should stay silent when the web channel is off', async () => {
    const banner = await create(false, null, serverEnvironmentOf(3000, undefined, false));

    await banner.show(REMOTE_LINK);
    await banner.announce();

    expect(terminal.writes).toHaveLength(0);
  });

  it('should never write to the logger', async () => {
    const banner = await create();

    await banner.show(REMOTE_LINK);

    expect(Logger.prototype.log).not.toHaveBeenCalled();
  });
});
