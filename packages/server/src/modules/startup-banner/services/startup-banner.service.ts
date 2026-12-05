import { Inject, Injectable } from '@nestjs/common';
import { styleText } from 'node:util';
import { toString as qrToString } from 'qrcode';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import { ILanAddressPort } from '../ports/lan-address.port.js';
import { ITerminalPort } from '../ports/terminal.port.js';


/** The port of the web app's dev and preview servers (`packages/web/rsbuild.config.ts`), which proxy to this server. */
const WEB_DEV_PORT = 5173;
const TOKEN_CAUTION = 'It carries the access token, so keep it private:';

type BannerLines = { readonly qrUrl: string; readonly lines: readonly ({ text: string } | { url: string })[] };

/**
 * The banner the person who starts the server reads: the QR code, the URL and the access token, each explained. It goes
 * straight to the terminal, never through the logger, since it holds the token and log files get shared.
 */
@Injectable()
export class StartupBannerService {
  private latest?: { readonly remoteLink: string | null };
  private shown?: { readonly remoteLink: string | null };
  private ready = false;

  constructor(
    private readonly accessToken: AccessTokenService,
    private readonly environment: ServerEnvironmentService,
    @Inject(ILanAddressPort) private readonly lanAddress: ILanAddressPort,
    @Inject(ITerminalPort) private readonly terminal: ITerminalPort,
  ) {}

  /** Records the link of remote access now (null while it is off) and prints it once the server is ready. */
  async show(remoteLink: string | null): Promise<void> {
    this.latest = { remoteLink };
    await this.print();
  }

  /**
   * Called once the server listens and Nest has flushed its startup logs, so the banner ends up below them. It prints
   * the latest value, and every later one as it comes.
   */
  async announce(): Promise<void> {
    this.ready = true;
    await this.print();
  }

  /** Prints the latest value, unless the web channel is off, which leaves no URL or token to show, or unless these very values are on screen. */
  private async print(): Promise<void> {
    if (!this.ready || !this.environment.webEnabled() || !this.latest || this.shown?.remoteLink === this.latest.remoteLink) {
      return;
    }
    const { remoteLink } = this.latest;
    this.shown = this.latest;
    const token = this.accessToken.token();
    const { qrUrl, lines } = remoteLink ? this.remoteLines(remoteLink) : this.localLines(token);
    const qr = await this.qrCode(qrUrl);
    this.terminal.write([
      '',
      this.paint(['bold', 'green'], 'Agent Remote Control is ready'),
      '',
      qr,
      '',
      ...lines.map(line => ('url' in line ? this.paint(['bold', 'cyan'], line.url) : this.paint('dim', line.text))),
      '',
      this.paint('dim', 'Access token: paste it into the page if it asks for it, and keep it secret, since it lets whoever has it run agents on this machine:'),
      this.paint(['bold', 'yellow'], token),
      '',
      '',
    ].join('\n'));
  }

  private remoteLines(remoteLink: string): BannerLines {
    return {
      qrUrl: remoteLink,
      lines: [
        { text: 'Scan the code with your phone camera to open Agent Remote Control from anywhere, already signed in.' },
        { text: `Or open this link in any browser. ${TOKEN_CAUTION}` },
        { url: remoteLink },
      ],
    };
  }

  /**
   * The server serves the built web app on its own port when `WEB_STATIC_DIR` is set (the Docker image does). Otherwise
   * the page comes from the web package's dev or preview server, which proxies the WebSocket back to this server. Both
   * listen on every interface, so a phone on the same network reaches the LAN address; with none, only this machine does.
   */
  private localLines(token: string): BannerLines {
    const port = this.environment.staticDirectory() ? this.environment.port() : WEB_DEV_PORT;
    const urlAt = (host: string) => `http://${host}:${port}/#token=${encodeURIComponent(token)}`;
    const localhost = urlAt('localhost');
    const lan = this.lanAddress.current();
    if (!lan) {
      return {
        qrUrl: localhost,
        lines: [
          { text: 'Remote access is off, so this code and link work on this machine only. Turn remote access on in the settings to reach it from your phone.' },
          { text: `Open this link in a browser on this machine. ${TOKEN_CAUTION}` },
          { url: localhost },
        ],
      };
    }
    const lanUrl = urlAt(lan);
    return {
      qrUrl: lanUrl,
      lines: [
        { text: 'Scan the code with a phone on the same Wi-Fi to open Agent Remote Control, already signed in. Turn remote access on in the settings to reach it from anywhere.' },
        { text: `Or open this link on any device on your network. ${TOKEN_CAUTION}` },
        { url: lanUrl },
        { text: 'On this machine:' },
        { url: localhost },
      ],
    };
  }

  /**
   * Half-block characters, two rows of modules per line. With colors, the library draws black modules on a white
   * background, which scans on any terminal theme; without them, plain characters that assume a dark theme.
   */
  private async qrCode(text: string): Promise<string> {
    const qr = await qrToString(text, this.terminal.colors ? { type: 'terminal', small: true } : { type: 'utf8' });
    return qr.trimEnd();
  }

  private paint(format: Parameters<typeof styleText>[0], text: string): string {
    return this.terminal.colors ? styleText(format, text, { validateStream: false }) : text;
  }
}
