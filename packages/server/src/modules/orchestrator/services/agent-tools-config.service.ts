import { Inject, Injectable } from '@nestjs/common';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';


@Injectable()
export class AgentToolsConfigService {
  constructor(@Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort) {}

  /** `AGENT_MCP_ENABLED=false` leaves every agent on requests written as tags. */
  isEnabled(): boolean {
    return this.settings.get('AGENT_MCP_ENABLED');
  }
}
