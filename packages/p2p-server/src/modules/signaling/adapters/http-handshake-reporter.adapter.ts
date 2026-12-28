import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import type { Handshake, IHandshakeReporterPort } from '../ports/handshake-reporter.port.js';


const REQUEST_TIMEOUT_MS = 5_000;
const RETRY_DELAY_MS = 30_000;
const MAX_QUEUED = 500;

type HandshakeEvent = Handshake & {
  readonly type: 'handshake';
  readonly project: 'arc';
  readonly occurredAt: string;
};

@Injectable()
export class HttpHandshakeReporterAdapter implements IHandshakeReporterPort, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HttpHandshakeReporterAdapter.name);
  private readonly enabled = process.env.P2P_DASHBOARD_ENABLED === 'true';
  private readonly endpoint = this.parseEndpoint(process.env.P2P_DASHBOARD_URL);
  private readonly queue: HandshakeEvent[] = [];
  private sending = false;
  private stopped = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  onModuleInit(): void {
    if (this.enabled && !this.endpoint) {
      this.logger.warn('Dashboard events: off, because P2P_DASHBOARD_URL is not an http(s) address');
      return;
    }
    this.logger.log(`Dashboard events: ${this.enabled ? 'on' : 'off'}`);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    this.queue.length = 0;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  report({ id, path }: Handshake): void {
    if (this.stopped || !this.enabled || !this.endpoint || this.queue.length >= MAX_QUEUED) {
      return;
    }
    this.queue.push({ type: 'handshake', id, project: 'arc', path, occurredAt: new Date().toISOString() });
    if (!this.sending && !this.retryTimer) {
      void this.sendQueue(this.endpoint);
    }
  }

  private async sendQueue(endpoint: URL): Promise<void> {
    this.sending = true;
    while (this.queue.length > 0) {
      const status = await this.post(endpoint, this.queue[0]!);
      if (this.stopped) {
        break;
      }
      if (status === null || status >= 500) {
        this.logger.warn(`The dashboard did not take ${this.queue.length} events: ${status ?? 'no answer'}`);
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          void this.sendQueue(endpoint);
        }, RETRY_DELAY_MS);
        break;
      }
      if (status >= 300) {
        this.logger.warn(`The dashboard refused an event: ${status}`);
      }
      this.queue.shift();
    }
    this.sending = false;
  }

  private async post(endpoint: URL, event: HandshakeEvent): Promise<number | null> {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(event),
        redirect: 'manual',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      await response.body?.cancel();
      return response.status;
    } catch {
      return null;
    }
  }

  private parseEndpoint(raw: string | undefined): URL | null {
    const base = raw?.trim();
    if (!base || !/^https?:\/\//i.test(base) || !URL.canParse(base)) {
      return null;
    }
    const url = new URL(base);
    if (url.username || url.password || url.search || url.hash) {
      return null;
    }
    url.pathname = `${url.pathname.replace(/\/+$/, '')}/events`;
    return url;
  }
}
