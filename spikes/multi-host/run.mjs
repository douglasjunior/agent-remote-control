// Driver: serves the page on :4320, starts two host processes per browser run and
// collects the results the page posts back. Usage: node run.mjs [chromium] [webkit]
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const resultsDir = path.join(here, 'results');
const PAGE_PORT = 4320;
const HOSTS = [
  { name: 'A', port: 4321 },
  { name: 'B', port: 4322 },
];
const engines = { chromium, webkit };
const requested = process.argv.slice(2);
const runs = (requested.length ? requested : Object.keys(engines)).filter((n) => engines[n]);

let resolveResults = null;
const server = http.createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/results') {
    let body = '';
    for await (const chunk of req) body += chunk;
    res.writeHead(204).end();
    resolveResults?.(JSON.parse(body));
    return;
  }
  const file = req.url === '/' ? 'index.html' : req.url.slice(1);
  try {
    const data = await readFile(path.join(here, 'public', file));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});

function waitForResults(timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out waiting for results')), timeoutMs);
    resolveResults = (value) => {
      clearTimeout(timer);
      resolve(value);
    };
  });
}

async function startHost({ name, port }, logStream) {
  const child = spawn(process.execPath, [path.join(here, 'host.mjs'), String(port), `host-${name}`], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.pipe(logStream, { end: false });
  child.stderr.pipe(logStream, { end: false });
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`http://localhost:${port}/stats`);
      if (res.ok) return child;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill('SIGTERM');
  throw new Error(`host ${name} did not start on ${port}`);
}

function stopHost(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', resolve);
    child.kill('SIGTERM');
    setTimeout(() => child.kill('SIGKILL'), 2000).unref();
  });
}

async function runBrowser(name) {
  await mkdir(resultsDir, { recursive: true });
  const logStream = createWriteStream(path.join(resultsDir, `${name}.hosts.log`));
  const hosts = [];
  let browser;
  try {
    for (const host of HOSTS) hosts.push(await startHost(host, logStream));
    browser = await engines[name].launch({
      headless: true,
      args: name === 'chromium' ? ['--disable-features=WebRtcHideLocalIpsWithMdns'] : [],
    });
    const page = await browser.newPage();
    page.on('console', (m) => console.log(`[${name} page] ${m.text()}`));
    page.on('pageerror', (e) => console.log(`[${name} pageerror] ${e.message}`));
    const results = waitForResults(15 * 60 * 1000);
    await page.goto(`http://localhost:${PAGE_PORT}/`);
    const data = await results;
    data.browserVersion = browser.version();
    await writeFile(path.join(resultsDir, `${name}.json`), JSON.stringify(data, null, 2));
    console.log(`[${name}] results written to ${path.join(resultsDir, `${name}.json`)}`);
  } finally {
    await browser?.close().catch(() => {});
    for (const child of hosts) await stopHost(child);
    logStream.end();
  }
}

await new Promise((resolve) => server.listen(PAGE_PORT, resolve));
console.log(`page served on http://localhost:${PAGE_PORT}/`);
try {
  for (const name of runs) {
    await runBrowser(name);
  }
} finally {
  server.close();
}
