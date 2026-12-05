// Tiny signaling relay: the browser POSTs an offer and gets the host's answer; the host long-polls for offers.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

let offer = null, offerWaiter = null, answerWaiter = null;
const body = async req => { let b = ''; for await (const c of req) b += c; return b; };

createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/page') {
    res.writeHead(200, { 'content-type': 'text/html' }).end(await readFile(new URL('./page.html', import.meta.url)));
  } else if (req.method === 'POST' && req.url === '/offer') {
    offer = await body(req);
    offerWaiter?.(offer); offerWaiter = null;
    const answer = await new Promise(r => answerWaiter = r);
    res.writeHead(200, { 'content-type': 'application/json' }).end(answer);
  } else if (req.method === 'GET' && req.url === '/offer') {
    const o = offer ?? await new Promise(r => offerWaiter = r);
    offer = null;
    res.writeHead(200, { 'content-type': 'application/json' }).end(o);
  } else if (req.method === 'POST' && req.url === '/answer') {
    answerWaiter?.(await body(req)); answerWaiter = null;
    res.writeHead(204).end();
  } else if (req.url === '/reset') {
    offer = null; offerWaiter = null; answerWaiter = null; res.writeHead(204).end();
  } else res.writeHead(404).end();
}).listen(8080);
