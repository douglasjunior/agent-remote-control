// A stand-in for the ARC server: serves the built web app and answers its WebSocket with the fictitious fixtures,
// so the screenshots show the real interface without agents, tokens or user data. A second port serves the demo
// todo app that the live preview frames.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

import { WebSocketServer } from 'ws';

import * as fx from './fixtures.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

const REMOTE_LINK = 'https://remote.example.com/i/0a1b2c3d4e5f60718293#fp=demo&token=demo-token-not-real';

function todoPage(lang) {
  const t = fx.textsOf(lang);
  const items = t.todoItems.map((text, index) => `<li class="${index === 1 ? 'done' : ''}"><span class="box">${index === 1 ? '&#10003;' : ''}</span><span class="text">${text}</span><span class="due ${index === 3 ? 'late' : ''}">${t.todoDue[index]}</span></li>`).join('');
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;justify-content:center;background:linear-gradient(160deg,#eefaf8,#fff8ea);font-family:system-ui,sans-serif;color:#10201f}
main{width:min(460px,92vw);margin-top:9vh}h1{font-size:34px;margin:0 0 18px;letter-spacing:-.02em}
form{display:flex;gap:8px;margin-bottom:16px}input{flex:1;padding:12px 14px;border:1px solid #cfe3e0;border-radius:12px;font-size:15px}
button{padding:12px 18px;border:0;border-radius:12px;background:#0f8f84;color:#fff;font-weight:600;font-size:15px}
ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
li{display:flex;align-items:center;gap:12px;background:#fff;padding:14px;border-radius:14px;box-shadow:0 1px 3px rgba(16,32,31,.1)}
.box{width:22px;height:22px;border:2px solid #0f8f84;border-radius:7px;display:grid;place-items:center;color:#fff;font-size:13px}
.done .box{background:#0f8f84}.done .text{text-decoration:line-through;color:#7d8d8b}.text{flex:1}
.due{font-size:12px;padding:3px 9px;border-radius:99px;background:#e3f4f2;color:#0b6b62}.late{background:#fde4e1;color:#b3261e}
</style><main><h1>${t.todoHeading}</h1><form><input placeholder="${t.todoPlaceholder}"><button type="button">${t.todoAdd}</button></form><ul>${items}</ul></main></html>`;
}

function serveStatic(root, request, response) {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  let file = join(root, path);
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) {
    file = join(root, 'index.html');
  }
  response.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
}

/** Starts the fake server for one language and returns its web origin and a `close` function. */
export async function startFakeServer({ lang, webRoot }) {
  const t = fx.textsOf(lang);
  const todo = createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(todoPage(lang));
  });
  await new Promise(resolve => todo.listen(0, '127.0.0.1', resolve));
  const todoPort = todo.address().port;

  const web = createServer((request, response) => {
    const path = new URL(request.url, 'http://x').pathname;
    if (path === '/preview-config') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ origin: null }));
      return;
    }
    serveStatic(webRoot, request, response);
  });
  const sockets = new WebSocketServer({ server: web, path: '/ws' });

  const previewState = (project, task) => ({
    type: 'preview.state', project, ...(task && { task }), mode: 'dev', revision: 1, configured: true, status: 'running', proxyPort: todoPort,
  });

  sockets.on('connection', (socket) => {
    const send = event => socket.send(JSON.stringify(event));
    socket.on('message', (raw) => {
      const command = JSON.parse(String(raw));
      const id = fx.CONVERSATION_ID;
      switch (command.type) {
        case 'auth':
          send({ type: 'auth.ok' });
          send({ type: 'upload.limits', maxBytes: 10_485_760, maxAttachments: 10 });
          return;
        case 'ping': send({ type: 'pong' }); return;
        case 'conversation.list': send({ type: 'conversation.list', conversations: fx.conversationList(lang) }); return;
        case 'conversation.history':
          send({
            type: 'conversation.history', conversationId: command.conversationId, entries: command.conversationId === id ? fx.entries(lang) : [],
            start: 0, state: command.conversationId === id ? 'running' : 'idle', ...(command.conversationId === id && { draft: t.draft }),
          });
          return;
        case 'agents.list': send({ type: 'agents.list', agents: fx.AGENT_OPTIONS }); return;
        case 'projects.list': send({ type: 'projects.list', projects: [fx.PROJECT] }); return;
        case 'profiles.get': send({ type: 'profiles', conversationId: command.conversationId, configured: true, profiles: fx.profiles(), appliedSquad: { id: 'squad-1', name: t.squadNames[0] }, customized: false }); return;
        case 'squads.list': send({ type: 'squads', squads: fx.squads(lang) }); return;
        case 'models.list': send({ type: 'models.list', agentId: command.agentId, models: fx.MODELS[command.agentId] ?? [] }); return;
        case 'efforts.list': send({ type: 'efforts.list', agentId: command.agentId, modelId: command.modelId, efforts: fx.EFFORTS }); return;
        case 'artifacts.list': send({ type: 'artifacts.list', conversationId: command.conversationId, artifacts: fx.artifacts(lang) }); return;
        case 'artifact.get': send({ type: 'artifact.detail', conversationId: command.conversationId, artifact: fx.artifactDetail(lang, command.id) }); return;
        case 'skills.list': send({ type: 'skills.list', skills: [] }); return;
        case 'settings.get': send({ type: 'settings', settings: fx.settings(), restart: { pending: [], available: true } }); return;
        case 'agents.availability': send({ type: 'agents.availability', agents: fx.availability() }); return;
        case 'auth.status': send({ type: 'auth.status', agents: fx.authStatus(), fetchedAt: new Date().toISOString() }); return;
        case 'quota.get': send({ type: 'quota.report', reports: [], fetchedAt: new Date().toISOString() }); return;
        case 'requirements.get': send({ type: 'requirements', git: { ok: true }, node: { ok: true, version: '24.23.0' }, pnpm: { ok: true }, installable: [] }); return;
        case 'remote.link.get': send({ type: 'remote.link', link: REMOTE_LINK }); return;
        case 'push.key': send({ type: 'push.key', enabled: false, publicKey: '' }); return;
        case 'questions.pending': send({ type: 'questions.pending', questions: [] }); return;
        case 'prompts.history': send({ type: 'prompts.list', requestId: command.requestId, prompts: [] }); return;
        case 'preview.open': case 'preview.retry': send(previewState(command.project, command.task)); return;
        case 'preview.targets': send({ type: 'preview.targets', conversationId: command.conversationId, taskIds: [] }); return;
        case 'preview.ticket': send({ type: 'preview.ticket', requestId: command.requestId, project: command.project, ...(command.task && { task: command.task }), port: todoPort, ticket: 'demo-ticket' }); return;
        default:
          console.warn('fake server: unanswered command', command.type);
      }
    });
  });

  await new Promise(resolve => web.listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${web.address().port}`,
    close: async () => {
      sockets.clients.forEach(client => client.terminate());
      await Promise.all([new Promise(resolve => web.close(resolve)), new Promise(resolve => todo.close(resolve))]);
    },
  };
}
