import { isLoopbackHostname } from '@agent-remote-control/protocol/loopback';
import { Inject, Injectable } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { win32 } from 'node:path';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';


/**
 * How the server is started: the `PORT` and `HOST` it listens on, `WEB_ENABLED` and `WEB_STATIC_DIR`, the built web
 * app it serves. Each is the value the server started with, whatever is saved since.
 */
@Injectable()
export class ServerEnvironmentService {
  constructor(@Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort) {}

  port(): number {
    return this.settings.started('PORT');
  }

  /** The address the server listens on: every interface unless `HOST` names one, as the desktop app does with `127.0.0.1`. */
  host(): string {
    return this.settings.started('HOST');
  }

  /** Whether only this machine reaches the server, which leaves no LAN address to show. */
  loopbackOnly(): boolean {
    return isLoopbackHostname(this.host());
  }

  webEnabled(): boolean {
    return this.settings.started('WEB_ENABLED');
  }

  /** Undefined when the server does not serve the web app. */
  staticDirectory(): string | undefined {
    return this.settings.started('WEB_STATIC_DIR').trim() || undefined;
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
