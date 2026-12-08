import { createServer, Server } from 'node:net';

import { IPreferencesFile, Preferences } from '../preferences.js';

import { PortPicker, type PortProbe, probePort } from './port-picker.js';


const HOST = '127.0.0.1';

class MemoryFile implements IPreferencesFile {
  constructor(public text?: string) {}

  read() {
    return this.text;
  }

  write(text: string) {
    this.text = text;
  }
}

/** A probe over a set of taken ports that hands out the free ones in order from `next`, recording each probe. */
function fakeProbe(taken: readonly number[] = [], next = 6000) {
  const probed: [string, number][] = [];
  let free = next;
  const probe: PortProbe = async (host, port) => {
    probed.push([host, port]);
    if (taken.includes(port)) {
      throw Object.assign(new Error('listen EADDRINUSE'), { code: 'EADDRINUSE' });
    }
    return port === 0 ? free++ : port;
  };
  return { probe, probed };
}

const preferencesWith = (serverPort?: number) => new Preferences(new MemoryFile(serverPort === undefined ? undefined : JSON.stringify({ serverPort })));

describe('PortPicker', () => {
  it('should pick a free port on the loopback address the renderer reaches on the first start, and remember it', async () => {
    const { probe, probed } = fakeProbe();
    const preferences = preferencesWith();
    const picker = new PortPicker(probe, preferences);

    expect(await picker.pick()).toBe(6000);
    expect(picker.current).toBe(6000);
    expect(probed).toEqual([[HOST, 0]]);
    expect(preferences.get().serverPort).toBe(6000);
  });

  it('should keep the port used last time while it is free, so the links of the network survive restarts', async () => {
    const { probe, probed } = fakeProbe();
    const picker = new PortPicker(probe, preferencesWith(4321));

    expect(await picker.pick()).toBe(4321);
    expect(await picker.pick()).toBe(4321);
    expect(probed).toEqual([[HOST, 4321], [HOST, 4321]]);
  });

  it('should pick a new free port and remember it when the port used last time is taken', async () => {
    const { probe } = fakeProbe([4321]);
    const preferences = preferencesWith(4321);
    const picker = new PortPicker(probe, preferences);

    expect(await picker.pick()).toBe(6000);
    expect(preferences.get().serverPort).toBe(6000);
  });

  it('should write the preferences only when the port changes', async () => {
    const { probe } = fakeProbe();
    const file = new MemoryFile(JSON.stringify({ serverPort: 4321 }));
    const write = rs.spyOn(file, 'write');
    const picker = new PortPicker(probe, new Preferences(file));

    await picker.pick();
    expect(write).not.toHaveBeenCalled();
    await picker.pickNew();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('should pick a new free port on request, whatever was used last, and remember it', async () => {
    const { probe, probed } = fakeProbe();
    const preferences = preferencesWith(4321);
    const picker = new PortPicker(probe, preferences);

    expect(await picker.pickNew()).toBe(6000);
    expect(probed).toEqual([[HOST, 0]]);
    expect(picker.current).toBe(6000);
    expect(preferences.get().serverPort).toBe(6000);
  });

  it('should refuse to tell a port before one was picked', () => {
    expect(() => new PortPicker(fakeProbe().probe, preferencesWith()).current).toThrow('No port was picked.');
  });
});

describe('probePort', () => {
  let holder: Server | undefined;

  afterEach(() => {
    holder?.close();
    holder = undefined;
  });

  const hold = (port: number) => new Promise<void>((resolve, reject) => {
    holder = createServer();
    holder.once('error', reject);
    holder.listen(port, HOST, resolve);
  });

  it('should find a free port that can then be bound', async () => {
    const port = await probePort(HOST, 0);

    await hold(port);

    expect((holder!.address() as { port: number }).port).toBe(port);
  });

  it('should bind the port asked for when it is free, and fail while another holds it', async () => {
    const port = await probePort(HOST, 0);
    expect(await probePort(HOST, port)).toBe(port);

    await hold(port);

    await expect(probePort(HOST, port)).rejects.toThrow();
  });

  it('should fail on an address the machine does not have', async () => {
    await expect(probePort('203.0.113.1', 0)).rejects.toThrow();
  });
});
