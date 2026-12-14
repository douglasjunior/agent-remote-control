import { request as httpRequest } from 'node:http';
import * as actualNet from 'node:net' with { rstest: 'importActual' };
import { PassThrough } from 'node:stream';
import { WebSocket } from 'ws';

import { NodePreviewProxyAdapter } from './node-preview-proxy.adapter.js';


let upstreams: PassThrough[] = [];

/** Every upstream socket stays unconnected, the window a client that leaves at once falls into. */
rs.mock('node:net', () => ({
  ...actualNet,
  connect: rs.fn(() => {
    const upstream = new PassThrough();
    upstreams.push(upstream);
    return upstream;
  }),
}));

const LOOPBACK = '127.0.0.1';

describe('NodePreviewProxyAdapter upgrades', () => {
  beforeEach(() => {
    upstreams = [];
  });

  it('should end the upstream socket of a client that leaves before the upstream connects', async () => {
    const proxy = await new NodePreviewProxyAdapter().start({ host: LOOPBACK, targetPort: 1, sessionTtlMs: 60_000, onActivity: rs.fn() });
    const cookie = await new Promise<string>((resolve) => {
      httpRequest({ host: LOOPBACK, port: proxy.port, path: `/?__arc_ticket=${encodeURIComponent(proxy.issueTicket(LOOPBACK))}` }, (res) => {
        res.resume();
        resolve(res.headers['set-cookie']![0]!.split(';')[0]!);
      }).end();
    });

    const left = new WebSocket(`ws://${LOOPBACK}:${proxy.port}/hmr`, { headers: { Cookie: cookie } });
    left.on('error', () => undefined);
    await rs.waitFor(() => expect(upstreams).toHaveLength(1));
    left.terminate();

    await rs.waitFor(() => expect(upstreams[0]!.destroyed).toBe(true));
    await proxy.close();
  });
});
