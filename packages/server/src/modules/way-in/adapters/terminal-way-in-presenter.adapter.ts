import { Inject, Injectable } from '@nestjs/common';
import { styleText } from 'node:util';
import { toString as qrToString } from 'qrcode';

import type { WayIn } from '../models/way-in.model.js';
import { ITerminalPort } from '../ports/terminal.port.js';
import type { IWayInPresenterPort } from '../ports/way-in-presenter.port.js';


const TOKEN_CAUTION = 'It carries the access token, so keep it private:';

type BannerLines = { readonly qrUrl: string; readonly lines: readonly ({ text: string } | { url: string })[] };

/**
 * The banner the person who starts the server reads: the QR code, the URL and the access token, each explained. It goes
 * straight to the terminal, never through the logger, since it holds the token and log files get shared.
 */
@Injectable()
export class TerminalWayInPresenterAdapter implements IWayInPresenterPort {
  constructor(@Inject(ITerminalPort) private readonly terminal: ITerminalPort) {}

  async present(wayIn: WayIn): Promise<void> {
    const { qrUrl, lines } = wayIn.remoteLink ? this.remoteLines(wayIn.remoteLink) : this.localLines(wayIn);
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
      this.paint(['bold', 'yellow'], wayIn.token),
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

  /** With no LAN URL, only this machine reaches the page. The code holds the first LAN URL, the one of a private range when there is one. */
  private localLines({ localUrl, lanUrls }: WayIn): BannerLines {
    const [lanUrl] = lanUrls;
    if (!lanUrl) {
      return {
        qrUrl: localUrl,
        lines: [
          { text: 'Remote access is off, so this code and link work on this machine only. Turn remote access on in the settings to reach it from your phone.' },
          { text: `Open this link in a browser on this machine. ${TOKEN_CAUTION}` },
          { url: localUrl },
        ],
      };
    }
    return {
      qrUrl: lanUrl,
      lines: [
        { text: 'Scan the code with a phone on the same Wi-Fi to open Agent Remote Control, already signed in. Turn remote access on in the settings to reach it from anywhere.' },
        { text: `Or open ${lanUrls.length > 1 ? 'one of these links' : 'this link'} on any device on your network. ${TOKEN_CAUTION}` },
        ...lanUrls.map(url => ({ url })),
        { text: 'On this machine:' },
        { url: localUrl },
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
