import { Inject, Injectable } from '@nestjs/common';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';


@Injectable()
export class DelegationLimitsConfigService {
  constructor(@Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort) {}

  /** The longest specification the CEO may write for a delegation that names an artifact; `0` disables the limit. */
  getMaxSpecChars(): number {
    return this.settings.get('DELEGATION_SPEC_MAX_CHARS');
  }

  /** Whether a role that allows it runs one agent on each of several tasks at once, each in its own task folder. */
  allowsParallelDevelopers(): boolean {
    return this.settings.get('PARALLEL_DEVELOPERS');
  }

  /** The longest result with a verdict that reaches the CEO whole; `0` disables the cut. */
  getMaxResultChars(): number {
    return this.settings.get('AGENT_RESULT_MAX_CHARS');
  }
}
