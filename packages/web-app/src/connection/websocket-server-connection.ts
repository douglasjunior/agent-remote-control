import type { TokenSource } from './access-token-store.js';
import { ChannelServerConnection, type ChannelHandlers, type ServerChannel } from './channel-server-connection.js';


const UNAUTHORIZED_CLOSE_CODE = 4401;

/** One WebSocket to `url`; the token goes in the `auth` message once it opens. */
export function openWebSocketChannel(url: string, { onOpen, onMessage, onClose }: ChannelHandlers): ServerChannel {
  const socket = new WebSocket(url);
  socket.onopen = onOpen;
  socket.onmessage = message => onMessage(String(message.data));
  socket.onclose = event => onClose(event.code === UNAUTHORIZED_CLOSE_CODE ? 'unauthorized' : 'closed');
  return {
    send: text => socket.send(text),
    close: () => socket.close(),
  };
}

/** Reaches the server that serves the page, through its relative `/ws` endpoint. */
export class WebSocketServerConnection extends ChannelServerConnection {
  constructor(tokens: TokenSource) {
    super(tokens, 'websocket');
  }

  protected openChannel(_token: string, handlers: ChannelHandlers): ServerChannel {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    return openWebSocketChannel(`${protocol}://${location.host}/ws`, handlers);
  }
}
