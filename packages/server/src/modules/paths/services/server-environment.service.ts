import { Injectable } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { win32 } from 'node:path';


const DEFAULT_PORT = 3000;
const DEFAULT_HOST = '0.0.0.0';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

/** How the server is started: the boot-only `PORT` and `HOST` it listens on and `WEB_STATIC_DIR`, the built web app it serves. */
@Injectable()
export class ServerEnvironmentService {
  port(): number {
    return Number(process.env.PORT) || DEFAULT_PORT;
  }

  /** The address the server listens on: every interface unless `HOST` names one, as the desktop app does with `127.0.0.1`. */
  host(): string {
    return process.env.HOST?.trim() || DEFAULT_HOST;
  }

  /** Whether only this machine reaches the server, which leaves no LAN address to show. */
  loopbackOnly(): boolean {
    return LOOPBACK_HOSTS.has(this.host());
  }

  /** `WEB_ENABLED`: the web channel is on unless it is `false`. */
  webEnabled(): boolean {
    return process.env.WEB_ENABLED !== 'false';
  }

  /** Undefined when the server does not serve the web app. */
  staticDirectory(): string | undefined {
    return process.env.WEB_STATIC_DIR?.trim() || undefined;
  }

  /** `%SystemRoot%\System32` on Windows, where the programs that ship with the system live. */
  windowsSystemDirectory(): string {
    return win32.join(process.env.SystemRoot?.trim() || 'C:\\Windows', 'System32');
  }

  /** Docker writes `/.dockerenv` into every container. */
  runsInContainer(): boolean {
    return existsSync('/.dockerenv');
  }
}
