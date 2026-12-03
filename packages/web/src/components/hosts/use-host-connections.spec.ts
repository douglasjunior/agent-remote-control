import { WebRtcServerConnection } from '../../connection/webrtc-server-connection.js';
import { rememberHost } from '../../test/host-fixtures.js';

import { createHostConnection } from './use-host-connections.js';


describe('createHostConnection', () => {
  it('should reach the host over WebRTC with the token this browser keeps for it', () => {
    localStorage.clear();
    const { instanceId, fingerprint } = rememberHost(1, { token: 'secret' });

    const connection = createHostConnection({ instanceId, fingerprint, name: null, hasToken: true });

    expect(connection).toBeInstanceOf(WebRtcServerConnection);
    expect(connection.transport).toBe('webrtc');
    expect(connection.hasAccessToken()).toBe(true);
  });
});
