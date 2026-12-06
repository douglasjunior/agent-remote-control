import { CodedError } from '@agent-remote-control/protocol/server-message';


/** A setup failure whose message is fit to show the person, in plain words. */
export class SpeechSetupError extends CodedError {
  constructor(...args: ConstructorParameters<typeof CodedError>) {
    super(...args);
    this.name = 'SpeechSetupError';
  }
}
