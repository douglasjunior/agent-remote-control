import { Injectable } from '@nestjs/common';


const DEFAULT_PORT = 3000;

/** How the server is started: the boot-only `PORT` it listens on and `WEB_STATIC_DIR`, the built web app it serves. */
@Injectable()
export class ServerEnvironmentService {
  port(): number {
    return Number(process.env.PORT) || DEFAULT_PORT;
  }

  /** `WEB_ENABLED`: the web channel is on unless it is `false`. */
  webEnabled(): boolean {
    return process.env.WEB_ENABLED !== 'false';
  }

  /** Undefined when the server does not serve the web app. */
  staticDirectory(): string | undefined {
    return process.env.WEB_STATIC_DIR?.trim() || undefined;
  }
}
