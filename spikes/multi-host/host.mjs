// Host process: one WebRTC data-channel host reachable over a signaling HTTP endpoint.
// Usage: node host.mjs <httpPort> <name>
import http from 'node:http';
import nodeDataChannel from 'node-datachannel';

const port = Number(process.argv[2]);
const name = process.argv[3] ?? `host-${port}`;

const CHUNK_LOW = 256 * 1024;
const BUFFER_HIGH = 1024 * 1024;

nodeDataChannel.initLogger('Warning', (level, message) => console.log(`[${name}] libdatachannel ${level}: ${message}`));

const stats = {
  name,
  offers: 0,
  channels: {},
  messagesIn: {},
  peers: 0,
};
const peers = new Set();

function countMessage(label) {
  stats.messagesIn[label] = (stats.messagesIn[label] ?? 0) + 1;
}

function waitLow(ch) {
  if (ch.bufferedAmount() <= CHUNK_LOW) return Promise.resolve();
  return new Promise((resolve) => {
    ch.onBufferedAmountLow(() => resolve());
  });
}

async function sendBinaryPaced(ch, totalBytes, chunkSize) {
  const buf = Buffer.alloc(chunkSize, 0xab);
  ch.setBufferedAmountLowThreshold(CHUNK_LOW);
  let sent = 0;
  let falseReturns = 0;
  const startedAt = performance.now();
  while (sent < totalBytes) {
    if (ch.bufferedAmount() > BUFFER_HIGH) {
      await waitLow(ch);
      continue;
    }
    const size = Math.min(chunkSize, totalBytes - sent);
    if (!ch.sendMessageBinary(size === chunkSize ? buf : buf.subarray(0, size))) falseReturns += 1;
    sent += size;
  }
  while (ch.bufferedAmount() > 0) {
    await waitLow(ch);
  }
  return { ms: performance.now() - startedAt, falseReturns };
}

function handleArc(ch, msg) {
  countMessage('arc');
  if (typeof msg === 'string' && msg.startsWith('ping:')) {
    ch.sendMessage(`pong:${msg.slice(5)}`);
  }
}

function handlePreview(ch, msg) {
  countMessage('arc-preview');
  if (typeof msg !== 'string') {
    if (ch.upload) {
      ch.upload.bytes += msg.length;
      ch.upload.messages += 1;
    }
    return;
  }
  if (msg.startsWith('down-request:')) {
    const [, chunkSize, totalBytes] = msg.split(':').map(Number);
    ch.sendMessage(`down-begin:${chunkSize}:${totalBytes}`);
    sendBinaryPaced(ch, totalBytes, chunkSize).then(({ ms, falseReturns }) => {
      ch.sendMessage(`down-end:${ms.toFixed(2)}:${falseReturns}`);
      console.log(`[${name}] sent ${totalBytes} bytes in ${ms.toFixed(0)} ms (chunk ${chunkSize}, false returns ${falseReturns})`);
    });
  } else if (msg === 'up-begin') {
    ch.upload = { bytes: 0, messages: 0, startedAt: performance.now() };
  } else if (msg === 'up-end') {
    const u = ch.upload;
    const ms = performance.now() - u.startedAt;
    ch.upload = null;
    ch.sendMessage(`up-result:${JSON.stringify({ bytes: u.bytes, messages: u.messages, ms })}`);
  }
}

function attachChannel(dc) {
  const label = dc.getLabel();
  stats.channels[label] = (stats.channels[label] ?? 0) + 1;
  dc.onMessage((msg) => {
    if (label === 'arc') handleArc(dc, msg);
    else if (label === 'arc-preview') handlePreview(dc, msg);
  });
}

function createPeer() {
  const peer = new nodeDataChannel.PeerConnection(`${name}-${stats.offers}`, { iceServers: [] });
  peers.add(peer);
  stats.peers = peers.size;
  peer.onDataChannel((dc) => {
    attachChannel(dc);
  });
  peer.onStateChange((state) => {
    if (state === 'closed' || state === 'failed' || state === 'disconnected') {
      peers.delete(peer);
      stats.peers = peers.size;
    }
  });
  return peer;
}

function answerOffer(sdp) {
  return new Promise((resolve, reject) => {
    const peer = createPeer();
    let answer = null;
    peer.onLocalDescription((desc, type) => {
      if (type === 'answer') answer = desc;
    });
    peer.onGatheringStateChange((state) => {
      if (state === 'complete' && answer) resolve(answer);
    });
    try {
      peer.setRemoteDescription(sdp, 'offer');
    } catch (err) {
      reject(err);
    }
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }
  if (req.method === 'POST' && req.url === '/offer') {
    stats.offers += 1;
    try {
      const { sdp } = JSON.parse(await readBody(req));
      const answer = await answerOffer(sdp);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ type: 'answer', sdp: answer }));
    } catch (err) {
      res.writeHead(500).end(String(err));
    }
    return;
  }
  if (req.method === 'GET' && req.url === '/stats') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(stats));
    return;
  }
  if (req.method === 'POST' && req.url === '/crash') {
    // Exits without closing peers, so the browser sees the connection vanish.
    res.writeHead(200).end('crashing', () => process.exit(0));
    return;
  }
  res.writeHead(404).end();
});

server.listen(port, () => {
  console.log(`[${name}] listening on http://localhost:${port}`);
});

function shutdown() {
  for (const peer of peers) peer.close();
  nodeDataChannel.cleanup();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
