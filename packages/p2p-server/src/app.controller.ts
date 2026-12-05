import { Controller, Get } from '@nestjs/common';

import { previewOrigin } from './modules/web-app/preview-config.js';


@Controller()
export class AppController {
  @Get('health')
  getHealth(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** The origin of the static preview server, `null` when this server has none configured. */
  @Get('preview-config')
  getPreviewConfig(): { origin: string | null } {
    return { origin: previewOrigin() };
  }
}
