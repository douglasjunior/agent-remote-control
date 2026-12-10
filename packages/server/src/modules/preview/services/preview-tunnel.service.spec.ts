import { PREVIEW_FRAME_TYPES as FRAME } from '@agent-remote-control/protocol/preview-frames';

import { createPreviewKit } from '../testing/create-preview-kit.js';
import { StubPreviewConnection, StubPreviewTransport, StubPreviewUpstream } from '../testing/stub-preview-tunnel.js';

import { PreviewTunnelService } from './preview-tunnel.service.js';


describe('PreviewTunnelService', () => {
  it('should serve every preview connection that arrives, until it is destroyed', async () => {
    const kit = createPreviewKit();
    const transport = new StubPreviewTransport();
    const service = new PreviewTunnelService(transport, kit.bundles, new StubPreviewUpstream(), kit.targets, kit.runs);
    service.onModuleInit();
    const connection = new StubPreviewConnection();

    transport.connect(connection);
    connection.receive(FRAME.target, 0, { project: 'missing', mode: 'dev', service: 'web' });
    await rs.waitFor(() => expect(connection.closed).toBe(true));
    service.onModuleDestroy();

    expect(connection.json(FRAME.error)).toEqual([{ message: 'Unknown project "missing"', status: 404 }]);
    expect(transport.listening).toBe(0);
  });

  it('should be destroyed before it started without failing', () => {
    const kit = createPreviewKit();

    expect(() => new PreviewTunnelService(new StubPreviewTransport(), kit.bundles, new StubPreviewUpstream(), kit.targets, kit.runs).onModuleDestroy()).not.toThrow();
  });
});
