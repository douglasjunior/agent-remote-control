// Host side (node-datachannel). Env: SIG (signaling base URL), ICE ("none" | "turn-udp" | "turn-tcp"), TURN_HOST.
// Answers one offer, serves probe requests and prints a RESULT line with its own selected pair.
import { createHmac } from 'node:crypto';
import nodeDataChannel from 'node-datachannel';

if (process.env.DC_LOG) nodeDataChannel.initLogger(process.env.DC_LOG, (l, m) => console.log('[dc]', l, m));
const SIG = process.env.SIG, ICE = process.env.ICE ?? 'none', TURN_HOST = process.env.TURN_HOST;
const username = `${Math.floor(Date.now() / 1000) + 3600}:spike-host`;
const password = createHmac('sha1', 'spike-secret').update(username).digest('base64');
// none: no ICE servers; stun: what production gives a host; stun-turn: host with a relay of its own
const iceServers = ICE === 'none' ? [] : [`stun:${TURN_HOST}:3478`];
if (ICE === 'stun-turn') iceServers.push({ hostname: TURN_HOST, port: 3478, username, password, relayType: 'TurnUdp' });

const pc = new nodeDataChannel.PeerConnection('host', { iceServers });
const candidates = [];
let gathered; const gatherDone = new Promise(r => gathered = r);
let answered; const answerReady = new Promise(r => answered = r);
pc.onLocalDescription(sdp => answered(sdp));
pc.onLocalCandidate((candidate, mid) => { candidates.push({ candidate, mid }); console.log('local', candidate); });
pc.onStateChange(s => console.log('state', s));
pc.onIceStateChange(s => console.log('ice', s));
pc.onGatheringStateChange(s => s === 'complete' && gathered());

let done; const finished = new Promise(r => done = r);
let data;
const chunk = Buffer.alloc(16 * 1024, 0x61);
pc.onDataChannel(ch => {
  console.log('channel', ch.getLabel());
  if (ch.getLabel() === 'data') { data = ch; return; }
  ch.onMessage(async raw => {
    const m = JSON.parse(raw);
    if (m.t === 'ping') ch.sendMessage(raw);
    if (m.t === 'probe') {
      let left = m.bytes;
      while (left > 0) {
        while (data.bufferedAmount() > 128 * 1024) await new Promise(r => { data.setBufferedAmountLowThreshold(64 * 1024); data.onBufferedAmountLow(r); });
        const n = Math.min(left, chunk.length); left -= n;
        data.sendMessageBinary(n === chunk.length ? chunk : chunk.subarray(0, n));
      }
    }
    if (m.t === 'bye') done();
  });
});

const offer = await (await fetch(`${SIG}/offer`)).json();
console.log('offer', offer.sdp.split('\n').filter(l => l.includes('candidate')).join('|'));
pc.setRemoteDescription(offer.sdp, 'offer');
const sdp = await answerReady;
await Promise.race([gatherDone, new Promise(r => setTimeout(r, 4000))]);
await fetch(`${SIG}/answer`, { method: 'POST', body: JSON.stringify({ sdp, candidates }) });
await Promise.race([finished, new Promise(r => setTimeout(r, 60000))]);
console.log('RESULT ' + JSON.stringify({ iceServers: ICE, selectedPair: pc.getSelectedCandidatePair(), localCandidates: candidates.map(c => c.candidate) }));
pc.close(); nodeDataChannel.cleanup(); process.exit(0);
