import { EventEmitter } from 'node:events';

import { NodePreviewNetworkAdapter } from './node-preview-network.adapter.js';


class FakeServer extends EventEmitter {
  address: () => unknown = () => ({ port: 41_234 });
  listened: { port: number; host: string } | null = null;

  listen(port: number, host: string, callback: () => void): void {
    this.listened = { port, host };
    callback();
  }

  close(callback: () => void): void {
    callback();
  }
}

class FakeSocket extends EventEmitter {
  destroyed = false;

  destroy(): void {
    this.destroyed = true;
  }
}

let server: FakeServer;
let socket: FakeSocket;
let connectOptions: unknown;

rs.mock('node:net', () => ({
  createServer: rs.fn(() => server),
  connect: rs.fn((options: unknown) => {
    connectOptions = options;
    return socket;
  }),
}));

describe('NodePreviewNetworkAdapter', () => {
  const adapter = new NodePreviewNetworkAdapter();

  beforeEach(() => {
    server = new FakeServer();
    socket = new FakeSocket();
  });

  describe('findFreePort', () => {
    it('should ask the system for a port on the loopback interface and give it back', async () => {
      await expect(adapter.findFreePort()).resolves.toBe(41_234);
      expect(server.listened).toEqual({ port: 0, host: '127.0.0.1' });
    });

    it('should give 0 when the server has no address', async () => {
      server.address = () => null;

      await expect(adapter.findFreePort()).resolves.toBe(0);
    });

    it('should reuse the preferred port when it is free', async () => {
      server.address = () => ({ port: 5234 });

      await expect(adapter.findFreePort(5234)).resolves.toBe(5234);
      expect(server.listened).toEqual({ port: 5234, host: '127.0.0.1' });
    });

    it('should fall back to a free port when the preferred port is taken', async () => {
      let attempt = 0;
      server.listen = (port: number, host: string, callback: () => void) => {
        attempt++;
        if (attempt === 1) {
          server.emit('error', new Error('EADDRINUSE'));
          return;
        }
        server.listened = { port, host };
        callback();
      };

      await expect(adapter.findFreePort(5234)).resolves.toBe(41_234);
      expect(server.listened).toEqual({ port: 0, host: '127.0.0.1' });
    });

    it('should fail when the server cannot listen', async () => {
      server.listen = () => {
        server.emit('error', new Error('EADDRNOTAVAIL'));
      };

      await expect(adapter.findFreePort()).rejects.toThrow('EADDRNOTAVAIL');
    });
  });

  describe('isListening', () => {
    it('should be true when the port accepts a connection, closing the probe', async () => {
      const probe = adapter.isListening(5200);
      socket.emit('connect');

      await expect(probe).resolves.toBe(true);
      expect(connectOptions).toEqual({ host: '127.0.0.1', port: 5200, timeout: 1_000 });
      expect(socket.destroyed).toBe(true);
    });

    it('should be false when the connection fails', async () => {
      const probe = adapter.isListening(5200);
      socket.emit('error', new Error('ECONNREFUSED'));

      await expect(probe).resolves.toBe(false);
    });

    it('should be false when the port does not answer in time', async () => {
      const probe = adapter.isListening(5200);
      socket.emit('timeout');

      await expect(probe).resolves.toBe(false);
      expect(socket.destroyed).toBe(true);
    });
  });
});
