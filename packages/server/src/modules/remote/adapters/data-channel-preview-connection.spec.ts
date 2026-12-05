import { FakeRemoteChannel, FakeRemotePeerFactory } from '../testing/fake-remote-peer.js';

import { DataChannelPreviewConnection } from './data-channel-preview-connection.js';
import { RemotePreviewTransportAdapter } from './remote-preview-transport.adapter.js';


describe('DataChannelPreviewConnection', () => {
  const setup = () => {
    const channel = new FakeRemoteChannel('arc-preview');
    const peer = new FakeRemotePeerFactory().create({ iceServers: [], certificatePath: '/c', keyPath: '/k' });
    return { channel, peer, connection: new DataChannelPreviewConnection(channel, peer) };
  };

  it('should pass binary frames both ways', () => {
    const { channel, connection } = setup();
    const received: number[][] = [];
    const unsubscribe = connection.onFrame(frame => received.push([...frame]));

    channel.receiveBinary(new Uint8Array([1, 2]));
    unsubscribe();
    channel.receiveBinary(new Uint8Array([3]));
    connection.sendFrame(new Uint8Array([4]));

    expect(received).toEqual([[1, 2]]);
    expect(channel.sentBinary).toEqual([new Uint8Array([4])]);
  });

  it('should report the close of the channel and close it', () => {
    const { channel, connection } = setup();
    const closed = rs.fn();
    connection.onClose(closed);

    channel.emitClose();
    connection.close();

    expect(closed).toHaveBeenCalledOnce();
    expect(channel.closed).toBe(true);
  });

  it('should ask the peer whether a relay carries it', () => {
    const { peer, connection } = setup();
    expect(connection.isRelayed()).toBe(false);

    (peer as { relayed: boolean | undefined }).relayed = undefined;

    expect(connection.isRelayed()).toBeUndefined();
  });
});

describe('RemotePreviewTransportAdapter', () => {
  it('should listen to the preview connections of the remote transport', () => {
    const onPreviewConnection = rs.fn(() => () => undefined);
    const adapter = new RemotePreviewTransportAdapter({ onPreviewConnection } as never);
    const listener = rs.fn();

    adapter.onConnection(listener);

    expect(onPreviewConnection).toHaveBeenCalledWith(listener);
  });
});
