import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';

import { DataDirectoryService } from '../../paths/services/data-directory.service.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { ILockedFilesPort } from '../../storage/ports/locked-files.port.js';


const TOKEN_FILE_MODE = 0o600;

/** The token that lets a browser drive the agents of this host, locally over the WebSocket and remotely alike. */
@Injectable()
export class AccessTokenService implements OnModuleInit {
  private stored?: string;

  constructor(
    private readonly dataDirectory: DataDirectoryService,
    @Inject(ILockedFilesPort) private readonly files: ILockedFilesPort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
  ) {}

  /**
   * Takes the `WEB_ACCESS_TOKEN` setting once, since a new token applies on restart, or generates the token under the
   * file's lock, so hosts that start together on one `DATA_DIR` share one token.
   */
  async onModuleInit(): Promise<void> {
    this.stored = this.settings.get('WEB_ACCESS_TOKEN').trim() || undefined;
    if (this.stored) {
      return;
    }
    const file = this.files.text(join(this.dataDirectory.resolve(), 'web', 'access-token'), { mode: TOKEN_FILE_MODE });
    const token = await file.update(current => (current?.trim() ? undefined : randomBytes(24).toString('base64url')));
    this.stored = token!.trim();
  }

  /** `WEB_ACCESS_TOKEN`, otherwise the one generated once into `<DATA_DIR>/web/access-token` when the module starts. */
  token(): string {
    const token = this.stored ?? (this.settings.get('WEB_ACCESS_TOKEN').trim() || undefined);
    if (!token) {
      throw new Error('The access token is read when the module starts');
    }
    return token;
  }

  verify(candidate: string): boolean {
    const expected = Buffer.from(this.token());
    const received = Buffer.from(candidate);
    return expected.length === received.length && timingSafeEqual(expected, received);
  }
}
