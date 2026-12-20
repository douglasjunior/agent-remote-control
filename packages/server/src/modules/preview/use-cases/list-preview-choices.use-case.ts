import { Inject, Injectable } from '@nestjs/common';

import { IPreviewChoicePort, type PreviewChoices } from '../ports/preview-choice.port.js';


/** The previews the person chose in a conversation, by project. */
@Injectable()
export class ListPreviewChoicesUseCase {
  constructor(@Inject(IPreviewChoicePort) private readonly choices: IPreviewChoicePort) {}

  execute(conversationId: string): Promise<PreviewChoices> {
    return this.choices.all(conversationId);
  }
}
