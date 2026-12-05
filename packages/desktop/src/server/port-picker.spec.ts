import { createServer, Server } from 'node:net';

import { findFreePort, PortPicker } from './port-picker.js';


const HOST = '127.0.0.1';

describe('PortPicker', () => {
  it('should hold the port it picked for the next start', async () => {
    const picker = new PortPicker(async () => 5001, () => HOST);

    expect(await picker.pick()).toBe(5001);
    expect(picker.current).toBe(5001);
  });

  it('should pick again at every call, on the address the server will bind', async () => {
    const probed: string[] = [];
    let host = '127.0.0.1';
    let next = 6000;
    const picker = new PortPicker(async (address) => {
      probed.push(address);
      return next++;
    }, () => host);

    await picker.pick();
    host = '0.0.0.0';
    await picker.pick();

    expect(probed).toEqual(['127.0.0.1', '0.0.0.0']);
    expect(picker.current).toBe(6001);
  });

  it('should refuse to tell a port before one was picked', () => {
    expect(() => new PortPicker(async () => 1, () => HOST).current).toThrow('No port was picked.');
  });
});

describe('findFreePort', () => {
  let holder: Server | undefined;

  afterEach(() => {
    holder?.close();
    holder = undefined;
  });

  it('should find a port that can then be bound', async () => {
    const port = await findFreePort(HOST);
    holder = createServer();

    await new Promise<void>((resolve, reject) => {
      holder!.once('error', reject);
      holder!.listen(port, HOST, resolve);
    });

    expect((holder.address() as { port: number }).port).toBe(port);
  });

  it('should fail on an address the machine does not have', async () => {
    await expect(findFreePort('203.0.113.1')).rejects.toThrow();
  });
});
