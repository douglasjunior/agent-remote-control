import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';

import { AppController } from '../../app.controller.js';

import { WebAppModule } from './web-app.module.js';


const THEME = 'document.documentElement.classList.add("dark");';

@Module({ imports: [WebAppModule], controllers: [AppController] })
class TestAppModule {}

describe('WebAppModule', () => {
  let webDir: string;
  let app: NestExpressApplication | undefined;

  const startApp = async () => {
    app = await NestFactory.create<NestExpressApplication>(TestAppModule, { logger: false });
    await app.init();
    return app.getHttpServer();
  };

  beforeEach(() => {
    webDir = mkdtempSync(join(tmpdir(), 'p2p-web-'));
    writeFileSync(join(webDir, 'index.html'), `<html>arc<script>${THEME}</script><script type="module" src="/assets/app.js"></script></html>`);
    mkdirSync(join(webDir, 'assets'));
    writeFileSync(join(webDir, 'assets', 'app.js'), 'export {};');
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    rs.unstubAllEnvs();
    rmSync(webDir, { recursive: true, force: true });
  });

  it('should answer the routes of an instance with the index page and keep /health', async () => {
    rs.stubEnv('P2P_WEB_DIR', webDir);
    const server = await startApp();

    expect((await request(server).get('/i/0123456789abcdef0123/c/web-1')).text).toContain('<html>arc');
    expect((await request(server).get('/health')).body).toEqual({ status: 'ok' });
  });

  it('should serve nothing without P2P_WEB_DIR', async () => {
    rs.stubEnv('P2P_WEB_DIR', '');
    const server = await startApp();

    expect((await request(server).get('/')).status).toBe(404);
  });

  it('should send the security headers, allowing only the inline scripts of the index page', async () => {
    rs.stubEnv('P2P_WEB_DIR', webDir);
    const server = await startApp();
    const page = await request(server).get('/i/0123456789abcdef0123');
    const asset = await request(server).get('/assets/app.js');
    const hash = createHash('sha256').update(THEME).digest('base64');

    expect(page.headers['content-security-policy']).toContain(`script-src 'self' 'sha256-${hash}'`);
    expect(page.headers['content-security-policy']).toContain('frame-ancestors \'none\'');
    expect(page.headers['content-security-policy']).toContain('manifest-src \'self\'');
    expect(page.headers['content-security-policy']).toContain('worker-src \'self\'');
    expect(page.headers).toMatchObject({
      'cache-control': 'no-store',
      'x-frame-options': 'SAMEORIGIN',
      'x-content-type-options': 'nosniff',
      'permissions-policy': expect.stringContaining('microphone=(self)'),
    });
    expect(page.headers['x-powered-by']).toBeUndefined();
    expect(page.headers['strict-transport-security']).toBeUndefined();
    expect(asset.headers['cache-control']).not.toBe('no-store');
    expect(asset.headers['x-content-type-options']).toBe('nosniff');
  });

  it('should let the push worker take a scope under /push/ and never serve it stale', async () => {
    rs.stubEnv('P2P_WEB_DIR', webDir);
    writeFileSync(join(webDir, 'push-sw.js'), 'self.skipWaiting();');
    const server = await startApp();

    const worker = await request(server).get('/push-sw.js');
    const asset = await request(server).get('/assets/app.js');

    expect(worker.headers).toMatchObject({ 'service-worker-allowed': '/push/', 'cache-control': 'no-cache' });
    expect(asset.headers['service-worker-allowed']).toBeUndefined();
  });

  it('should allow no inline script when the web app is not served', async () => {
    rs.stubEnv('P2P_WEB_DIR', '');
    const server = await startApp();

    expect((await request(server).get('/health')).headers['content-security-policy']).toContain('script-src \'self\';');
  });
  describe('the preview origin', () => {
    const PREVIEW_HOST = 'preview.arc.test';
    const APP_ORIGIN = 'https://arc.test';
    const previewHeaders = { Host: `abc123.${PREVIEW_HOST}` };

    beforeEach(() => {
      mkdirSync(join(webDir, 'preview'));
      writeFileSync(join(webDir, 'preview', 'sw.js'), 'const APP_ORIGIN = \'__ARC_APP_ORIGIN__\'; // __ARC_APP_ORIGIN__');
      writeFileSync(join(webDir, 'preview', 'boot.html'), '<p>boot</p>');
      writeFileSync(join(webDir, 'preview', 'relay.html'), '<p>relay</p>');
      rs.stubEnv('P2P_WEB_DIR', webDir);
      rs.stubEnv('P2P_PREVIEW_HOST', PREVIEW_HOST);
      rs.stubEnv('P2P_APP_ORIGIN', `${APP_ORIGIN}/`);
    });

    it('should serve the scripts of a preview subdomain with the app origin filled in, framed by the app only', async () => {
      const server = await startApp();

      const worker = await request(server).get('/__arc/sw.js').set(previewHeaders);

      expect(worker.status).toBe(200);
      expect(worker.text).toBe(`const APP_ORIGIN = '${APP_ORIGIN}'; // ${APP_ORIGIN}`);
      expect(worker.headers).toMatchObject({
        'content-type': 'text/javascript; charset=utf-8',
        'service-worker-allowed': '/',
        'content-security-policy': `frame-ancestors ${APP_ORIGIN}`,
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'cache-control': 'no-cache',
      });
      expect((await request(server).get('/__arc/relay.html').set(previewHeaders)).headers['service-worker-allowed']).toBeUndefined();
    });

    it('should answer a navigation with the boot page whatever its path, and a head request with no body', async () => {
      const server = await startApp();

      const page = await request(server).get('/some/deep/link').set(previewHeaders).set('Accept', 'text/html,*/*');
      const head = await request(server).head('/').set(previewHeaders).set('Accept', 'text/html');

      expect(page.text).toBe('<p>boot</p>');
      expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(head.status).toBe(200);
      expect(head.text).toBeUndefined();
    });

    it.each([
      ['a file that is not served', 'get', '/__arc/secret.js', 'text/html'],
      ['a file the build does not hold', 'get', '/__arc/relay.js', '*/*'],
      ['a request that is not a navigation', 'get', '/assets/app.js', '*/*'],
      ['a request that writes', 'post', '/__arc/sw.js', 'text/html'],
    ] as const)('should refuse %s with nothing of the app', async (_name, method, path, accept) => {
      const server = await startApp();

      const response = await request(server)[method](path).set(previewHeaders).set('Accept', accept);

      expect(response.status).toBe(404);
      expect(response.text).toBe('Not found');
      expect(response.headers['content-security-policy']).toBe(`frame-ancestors ${APP_ORIGIN}`);
    });

    it('should keep serving the web app on its own host, which only this app may frame previews from', async () => {
      const server = await startApp();

      const page = await request(server).get('/i/0123456789abcdef0123').set('Host', 'arc.test');
      const bare = await request(server).get('/__arc/sw.js').set('Host', PREVIEW_HOST);

      expect(page.text).toContain('<html>arc');
      expect(page.headers['content-security-policy']).toContain(`frame-src https://*.${PREVIEW_HOST}`);
      expect(page.headers['content-security-policy']).toContain('frame-ancestors \'none\'');
      expect(bare.text).toContain('<html>arc');
    });

    it('should match the host without its port and tell the app which host shows previews', async () => {
      rs.stubEnv('P2P_PREVIEW_HOST', 'preview.localhost:3100');
      rs.stubEnv('P2P_APP_ORIGIN', 'http://localhost:3100');
      const server = await startApp();

      const page = await request(server).get('/__arc/sw.js').set('Host', 'abc.preview.localhost:3100');
      const app = await request(server).get('/i/0123456789abcdef0123').set('Host', 'localhost:3100');
      const config = await request(server).get('/preview-config');

      expect(page.headers['content-security-policy']).toBe('frame-ancestors http://localhost:3100');
      expect(app.headers['content-security-policy']).toContain('frame-src http://*.preview.localhost:3100');
      expect(config.body).toEqual({ host: 'preview.localhost:3100' });
    });

    it('should serve no preview origin without both settings, and say so', async () => {
      rs.stubEnv('P2P_APP_ORIGIN', '');
      const server = await startApp();

      const page = await request(server).get('/__arc/sw.js').set(previewHeaders);
      const config = await request(server).get('/preview-config');

      expect(page.text).toContain('<html>arc');
      expect(page.headers['content-security-policy']).toContain('frame-src \'none\'');
      expect(config.body).toEqual({ host: null });
    });

    it('should answer 404 when the web build is not served', async () => {
      rs.stubEnv('P2P_WEB_DIR', '');
      const server = await startApp();

      expect((await request(server).get('/__arc/sw.js').set(previewHeaders)).status).toBe(404);
    });
  });
});
