import { failureOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IPreviewChoicePort } from '../ports/preview-choice.port.js';
import { PreviewTargetService } from '../services/preview-target.service.js';
import { previewChoices } from '../utils/preview-choices.util.js';


/** Keeps the preview the person picked in the panel for a project of a conversation, when the project offers it. */
@Injectable()
export class ChoosePreviewUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    @Inject(IPreviewChoicePort) private readonly choices: IPreviewChoicePort,
  ) {}

  async execute(input: { readonly conversationId: string; readonly project: string; readonly service: string }): Promise<{ readonly ok: true } | Refused> {
    const resolved = await this.targets.resolve(input.project);
    if (!resolved.ok) {
      return resolved;
    }
    if (!previewChoices(resolved.target.preview).some(offered => offered.name === input.service)) {
      return { ok: false, ...failureOf('preview.unknownService', { project: input.project, service: input.service }) };
    }
    await this.choices.save(input.conversationId, input.project, input.service);
    return { ok: true };
  }
}
