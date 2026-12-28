import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';

import { HttpHandshakeReporterAdapter } from './http-handshake-reporter.adapter.js';


type Sent = { url: string; body: Record<string, unknown> };

describe('HttpHandshakeReporterAdapter', () => {
  let sent: Sent[];
  let answer: () => Promise<Response>;
  let adapter: HttpHandshakeReporterAdapter | undefined;

  beforeEach(() => {
    rs.useFakeTimers({ now: new Date('2026-12-27T12:00:00Z'), toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    sent = [];
    answer = async () => new Response(null, { status: 204 });
    rs.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
      sent.push({ url: url.href, body: JSON.parse(init.body as string) as Record<string, unknown> });
      return answer();
    });
  });

  afterEach(() => {
    adapter?.onModuleDestroy();
    adapter = undefined;
    rs.useRealTimers();
    rs.unstubAllGlobals();
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
  });

  function start(enabled: string, url: string): HttpHandshakeReporterAdapter {
    rs.stubEnv('P2P_DASHBOARD_ENABLED', enabled);
    rs.stubEnv('P2P_DASHBOARD_URL', url);
    adapter = new HttpHandshakeReporterAdapter();
    adapter.onModuleInit();
    return adapter;
  }

  const settle = () => rs.advanceTimersByTimeAsync(0);

  it('should post each handshake with its path to the events of the dashboard', async () => {
    const reporter = start('true', 'http://dashboard.test:3301/');

    reporter.report({ id: 'a', path: 'direct' });
    reporter.report({ id: 'b', path: 'relay' });
    reporter.report({ id: 'c', path: 'unknown' });
    await settle();

    const event = { type: 'handshake', project: 'arc', occurredAt: '2026-12-27T12:00:00.000Z' };
    expect(sent).toEqual([
      { url: 'http://dashboard.test:3301/events', body: { ...event, id: 'a', path: 'direct' } },
      { url: 'http://dashboard.test:3301/events', body: { ...event, id: 'b', path: 'relay' } },
      { url: 'http://dashboard.test:3301/events', body: { ...event, id: 'c', path: 'unknown' } },
    ]);
  });

  it.each([
    ['the switch is off', 'false', 'http://dashboard.test:3301'],
    ['the switch is padded', ' true ', 'http://dashboard.test:3301'],
    ['the switch is missing', '', 'http://dashboard.test:3301'],
    ['the address is missing', 'true', ''],
    ['the address is not http', 'true', 'ftp://dashboard.test'],
    ['the address is malformed', 'true', 'http://[broken'],
    ['the address is not a URL', 'true', 'dashboard'],
    ['the address has credentials', 'true', 'https://user:password@dashboard.test'],
    ['the address has a query', 'true', 'https://dashboard.test?key=secret'],
    ['the address has a fragment', 'true', 'https://dashboard.test#secret'],
  ])('should send nothing when %s', async (_case, enabled, url) => {
    start(enabled, url).report({ id: 'a', path: 'direct' });
    await settle();

    expect(sent).toEqual([]);
  });

  it('should warn when it is on without a valid address', () => {
    const warn = Logger.prototype.warn;

    start('true', '');

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('P2P_DASHBOARD_URL'));
  });

  it.each([
    ['cannot be reached', () => Promise.reject(new Error('down'))],
    ['answers with an error', () => Promise.resolve(new Response('error', { status: 502 }))],
  ])('should keep the handshakes and send them 30 seconds later when the dashboard %s', async (_case, failure) => {
    const reporter = start('true', 'http://dashboard.test:3301');
    answer = failure;
    reporter.report({ id: 'a', path: 'direct' });
    await settle();
    reporter.report({ id: 'b', path: 'direct' });
    await settle();
    expect(sent.map(({ body }) => body.id)).toEqual(['a']);

    answer = async () => new Response(null, { status: 204 });
    await rs.advanceTimersByTimeAsync(30_000);

    expect(sent.map(({ body }) => body.id)).toEqual(['a', 'a', 'b']);
    expect(sent[1]!.body.occurredAt).toBe('2026-12-27T12:00:00.000Z');
  });

  it.each([302, 400])('should drop an event the dashboard refuses with %s and go on with the next', async (status) => {
    const reporter = start('true', 'http://dashboard.test:3301');
    answer = async () => new Response(null, { status });

    reporter.report({ id: 'a', path: 'direct' });
    reporter.report({ id: 'b', path: 'direct' });
    await settle();

    expect(sent.map(({ body }) => body.id)).toEqual(['a', 'b']);
  });

  it('should time out a stalled request after five seconds before scheduling a retry', async () => {
    const reporter = start('true', 'https://dashboard.test/base/');
    const controller = new AbortController();
    const timeout = rs.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    const fetch = rs.fn().mockResolvedValue(new Response(null, { status: 204 }))
      .mockImplementationOnce((_url: URL, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener('abort', () => reject(init.signal!.reason), { once: true });
      }));
    rs.stubGlobal('fetch', fetch);

    expect(reporter.report({ id: 'a', path: 'direct' })).toBeUndefined();
    expect(timeout).toHaveBeenCalledWith(5_000);
    expect(fetch).toHaveBeenCalledWith(new URL('https://dashboard.test/base/events'), expect.objectContaining({
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json' },
    }));

    controller.abort();
    await settle();
    await rs.advanceTimersByTimeAsync(29_999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await rs.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('should discard an in-flight failure on shutdown', async () => {
    const reporter = start('true', 'http://dashboard.test:3301');
    let fail!: (reason: Error) => void;
    const pending = new Promise<Response>((_resolve, reject) => {
      fail = reject;
    });
    answer = () => pending;
    reporter.report({ id: 'a', path: 'direct' });
    reporter.onModuleDestroy();
    reporter.report({ id: 'b', path: 'relay' });
    fail(new Error('down'));

    await rs.advanceTimersByTimeAsync(60_000);
    expect(sent.map(({ body }) => body.id)).toEqual(['a']);
    expect(Logger.prototype.warn).not.toHaveBeenCalled();
  });

  it('should hold no more than 500 handshakes and forget them when the server stops', async () => {
    const reporter = start('true', 'http://dashboard.test:3301');
    answer = () => Promise.reject(new Error('down'));
    for (let index = 0; index < 600; index += 1) {
      reporter.report({ id: String(index), path: 'direct' });
    }
    await settle();
    answer = async () => new Response(null, { status: 204 });
    await rs.advanceTimersByTimeAsync(30_000);
    expect(sent).toHaveLength(501);

    answer = () => Promise.reject(new Error('down'));
    reporter.report({ id: 'late', path: 'direct' });
    await settle();
    reporter.onModuleDestroy();
    await rs.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(502);
  });
});
