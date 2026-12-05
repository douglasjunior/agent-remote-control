import { createServer, Server } from 'node:net';

import { isPortFree, PortPicker, PREFERRED_PORT } from './port-picker.js';


describe('PortPicker', () => {
  it('should take the preferred port when it is free', async () => {
    expect(await new PortPicker(async () => true).first()).toBe(PREFERRED_PORT);
  });

  it('should take the first free port after a busy preferred one', async () => {
    const busy = new Set([PREFERRED_PORT, PREFERRED_PORT + 1]);

    expect(await new PortPicker(async port => !busy.has(port)).first()).toBe(PREFERRED_PORT + 2);
  });

  it('should pick a free port after the one another program holds', async () => {
    expect(await new PortPicker(async port => port !== 5001).after(5000)).toBe(5002);
    expect(await new PortPicker(async () => true).after(5000)).toBe(5001);
  });

  it('should fail when no port is free in the scan range', async () => {
    await expect(new PortPicker(async () => false).first()).rejects.toThrow('No free port from 4317.');
  });

  it('should stop at the last port', async () => {
    await expect(new PortPicker(async () => false).after(65_534)).rejects.toThrow('No free port');
  });
});

describe('isPortFree', () => {
  let holder: Server | undefined;

  afterEach(() => {
    holder?.close();
    holder = undefined;
  });

  it('should tell a held port from a free one', async () => {
    holder = createServer();
    await new Promise<void>(resolve => holder!.listen(0, resolve));
    const port = (holder.address() as { port: number }).port;

    expect(await isPortFree(port)).toBe(false);
    await new Promise(resolve => holder!.close(resolve));
    holder = undefined;
    expect(await isPortFree(port)).toBe(true);
  });
});
