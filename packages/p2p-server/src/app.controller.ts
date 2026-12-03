import { Controller, Get } from '@nestjs/common';

import { previewOriginConfig } from './modules/web-app/preview-origin.js';


@Controller()
export class AppController {
  @Get('health')
  getHealth(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** The domain whose subdomains show previews, `null` when this server serves none. */
  @Get('preview-config')
  getPreviewConfig(): { host: string | null } {
    return { host: previewOriginConfig()?.host ?? null };
  }
}
