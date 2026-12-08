import { toString as qrToString } from 'qrcode';

import type { WayIn } from '../models/way-in.model.js';
import { RecordingTerminal } from '../testing/recording-terminal.js';

import { TerminalWayInPresenterAdapter } from './terminal-way-in-presenter.adapter.js';


const TOKEN = 'a-secret/token';
const REMOTE_LINK = 'https://arc.example.com/i/abc#fp=def&token=a-secret%2Ftoken';
const LOCAL_URL = 'http://localhost:5173/#token=a-secret%2Ftoken';
const LAN_URL = 'http://192.168.1.20:5173/#token=a-secret%2Ftoken';
const ESCAPE = String.fromCharCode(27);

const wayIn = (overrides: Partial<WayIn> = {}): WayIn => ({ port: 3000, token: TOKEN, localUrl: LOCAL_URL, lanUrls: [], remoteLink: null, ...overrides });

describe('TerminalWayInPresenterAdapter', () => {
  let terminal: RecordingTerminal;

  const present = async (value: WayIn, colors = false) => {
    terminal = new RecordingTerminal(colors);
    await new TerminalWayInPresenterAdapter(terminal).present(value);
    return terminal.writes[0];
  };
  const lines = () => terminal.writes[0].split('\n');

  it('should show the title, the QR code of the remote link, the link and the token, each explained', async () => {
    const text = await present(wayIn({ remoteLink: REMOTE_LINK, lanUrls: [LAN_URL] }));

    const qr = (await qrToString(REMOTE_LINK, { type: 'utf8' })).trimEnd();
    expect(terminal.writes).toHaveLength(1);
    expect(text.startsWith('\nAgent Remote Control is ready\n\n')).toBe(true);
    expect(text.endsWith('\n\n')).toBe(true);
    const order = [qr, 'Scan the code with your phone camera', REMOTE_LINK, 'Access token:', `\n${TOKEN}\n`].map(part => text.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every(index => index >= 0)).toBe(true);
    expect(lines()).toContain(REMOTE_LINK);
    expect(lines()).not.toContain(LAN_URL);
    expect(text).not.toContain(ESCAPE + '[');
  });

  it('should show the LAN URL for the QR code and the local one for this machine when remote access is off', async () => {
    const text = await present(wayIn({ lanUrls: [LAN_URL] }));

    expect(lines()).toContain(LAN_URL);
    expect(lines()).toContain(LOCAL_URL);
    expect(text).toContain('phone on the same Wi-Fi');
    expect(text).toContain((await qrToString(LAN_URL, { type: 'utf8' })).trimEnd());
    expect(text).not.toContain('phone camera');
    expect(text).toContain('Or open this link on any device on your network.');
  });

  it('should list every LAN URL and draw the code of the first', async () => {
    const otherLanUrl = 'http://10.0.0.5:5173/#token=a-secret%2Ftoken';
    const text = await present(wayIn({ lanUrls: [LAN_URL, otherLanUrl] }));

    expect(lines()).toContain(LAN_URL);
    expect(lines()).toContain(otherLanUrl);
    expect(text).toContain('Or open one of these links on any device on your network.');
    expect(text).toContain((await qrToString(LAN_URL, { type: 'utf8' })).trimEnd());
  });

  it('should show only the local URL without a LAN URL', async () => {
    const text = await present(wayIn());

    expect(lines()).toContain(LOCAL_URL);
    expect(text).toContain('Remote access is off, so this code and link work on this machine only');
    expect(lines().filter(line => line.startsWith('http://'))).toHaveLength(1);
  });

  it('should color the banner when the terminal shows colors', async () => {
    const text = await present(wayIn({ remoteLink: REMOTE_LINK }), true);

    expect(text).toContain((await qrToString(REMOTE_LINK, { type: 'terminal', small: true })).trimEnd());
    expect(text).toContain(`${ESCAPE}[`);
    expect(text.replaceAll(new RegExp(`${ESCAPE}\\[[0-9;]*m`, 'g'), '')).toContain(`\n${TOKEN}\n`);
  });
});
