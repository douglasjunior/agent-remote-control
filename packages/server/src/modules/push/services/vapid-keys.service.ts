import { Inject, Injectable } from '@nestjs/common';
import { generateKeyPairSync } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';

import { DataDirectoryService } from '../../paths/services/data-directory.service.js';
import { ILockedFilesPort, type JsonFileOptions } from '../../storage/ports/locked-files.port.js';
import type { VapidKeys } from '../models/vapid-keys.model.js';


const vapidKeysSchema = z.object({ publicKey: z.string().min(1), privateKey: z.string().min(1) });

/** An uncompressed P-256 point starts with this byte, followed by the 32-byte `x` and `y`. */
const UNCOMPRESSED_POINT = Buffer.from([0x04]);

/**
 * The VAPID key pair of this host, kept in `<DATA_DIR>/push/vapid.json` (mode `0600`). It is created once, under the
 * file's lock so hosts that start together on one `DATA_DIR` create one pair: a new pair invalidates every
 * subscription, which the devices only renew on their next visit.
 */
@Injectable()
export class VapidKeysService {
  private loading?: Promise<VapidKeys>;

  constructor(
    private readonly dataDirectory: DataDirectoryService,
    @Inject(ILockedFilesPort) private readonly files: ILockedFilesPort,
  ) {}

  keys(): Promise<VapidKeys> {
    this.loading ??= this.loadOrCreate();
    return this.loading;
  }

  private async loadOrCreate(): Promise<VapidKeys> {
    const options: JsonFileOptions<VapidKeys | null> = {
      mode: 0o600,
      directoryMode: 0o700,
      empty: null,
      parse: (content) => {
        const parsed = vapidKeysSchema.safeParse(content);
        return parsed.success ? parsed.data : null;
      },
    };
    const file = this.files.json(join(this.dataDirectory.resolve(), 'push', 'vapid.json'), options);
    const keys = await file.update(current => current ?? this.generate());
    return keys!;
  }

  private generate(): VapidKeys {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const { x, y } = publicKey.export({ format: 'jwk' });
    const { d } = privateKey.export({ format: 'jwk' });
    const point = Buffer.concat([UNCOMPRESSED_POINT, Buffer.from(x!, 'base64url'), Buffer.from(y!, 'base64url')]);
    return { publicKey: point.toString('base64url'), privateKey: d! };
  }
}
